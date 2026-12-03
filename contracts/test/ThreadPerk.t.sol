// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {ThreadPerkEscrow} from "../ThreadPerkEscrow.sol";
import {ThreadPerkFactory} from "../ThreadPerkFactory.sol";

/// ERC-1271 wallet that approves exactly one digest.
contract MockWallet1271 {
    bytes32 public okDigest;

    constructor(bytes32 d) {
        okDigest = d;
    }

    function setDigest(bytes32 d) external {
        okDigest = d;
    }

    function isValidSignature(bytes32 hash, bytes calldata) external view returns (bytes4) {
        return hash == okDigest ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    receive() external payable {}
}

/// ERC-1271 wallet that approves everything but whose receive always reverts.
contract RevertingRecipient {
    function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) {
        return 0x1626ba7e;
    }

    receive() external payable {
        revert("no thanks");
    }
}

contract ThreadPerkTest is Test {
    ThreadPerkFactory internal factory;
    ThreadPerkEscrow internal escrow;

    address internal asker = makeAddr("asker");
    address internal other = makeAddr("otherAsker");
    address internal stranger = makeAddr("stranger");
    address internal author;
    uint256 internal authorPk;
    address internal author2;
    uint256 internal author2Pk;

    bytes32 internal constant QID = keccak256("question-1");
    bytes32 internal constant AID = keccak256("answer-1");
    bytes32 internal constant TXT = keccak256("some answer text");
    uint256 internal constant AMOUNT = 5 ether;
    uint64 internal deadline;

    event QuestionFunded(
        address indexed asker, bytes32 indexed questionId, address indexed escrow, uint256 amount, uint64 deadline
    );
    event Awarded(
        bytes32 indexed questionId, bytes32 indexed answerId, address indexed author, bytes32 textHash, uint256 amount
    );
    event Refunded(bytes32 indexed questionId, address indexed owner, uint256 amount);

    function setUp() public {
        vm.warp(1_700_000_000);
        deadline = uint64(block.timestamp + 7 days);
        (author, authorPk) = makeAddrAndKey("author");
        (author2, author2Pk) = makeAddrAndKey("author2");
        vm.deal(asker, 10_000_000 ether);
        vm.deal(other, 1_000_000 ether);
        factory = new ThreadPerkFactory();
        escrow = _create(asker, QID, AMOUNT, deadline);
    }

    // ---------- helpers ----------

    function _create(address who, bytes32 qid, uint256 amt, uint64 dl) internal returns (ThreadPerkEscrow) {
        vm.prank(who);
        return ThreadPerkEscrow(factory.createQuestion{value: amt}(qid, dl));
    }

    /// Independent EIP-712 digest computation (domain: ThreadPerk / 1 / chainid / escrow).
    function _digest(address esc, bytes32 aid, bytes32 txt, address auth) internal view returns (bytes32) {
        bytes32 domainSep = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("ThreadPerk"),
                keccak256("1"),
                block.chainid,
                esc
            )
        );
        bytes32 structHash = keccak256(
            abi.encode(keccak256("Answer(bytes32 answerId,bytes32 textHash,address author)"), aid, txt, auth)
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSep, structHash));
    }

    function _sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _sigFor(address esc, uint256 pk, address auth) internal view returns (bytes memory) {
        return _sign(pk, _digest(esc, AID, TXT, auth));
    }

    function _award(address auth, bytes memory sig) internal {
        vm.prank(asker);
        escrow.award(AID, TXT, auth, sig);
    }

    // ---------- factory ----------

    function test_FactoryCreatesAndFundsEscrow() public view {
        assertTrue(address(escrow) != address(0));
        assertEq(address(escrow).balance, AMOUNT);
        assertEq(escrow.owner(), asker);
        assertEq(escrow.questionId(), QID);
        assertEq(escrow.amount(), AMOUNT);
        assertEq(escrow.deadline(), deadline);
        assertEq(escrow.factory(), address(factory));
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Funded));
        assertEq(factory.escrowOf(asker, QID), address(escrow));
        assertEq(address(factory).balance, 0);
        assertTrue(escrow.isAnswerWindowOpen());
        assertFalse(escrow.isRefundable());
    }

    function test_FactoryEmitsQuestionFunded() public {
        bytes32 qid = keccak256("q-event");
        address predicted = vm.computeCreateAddress(address(factory), vm.getNonce(address(factory)));
        vm.expectEmit(true, true, true, true, address(factory));
        emit QuestionFunded(asker, qid, predicted, 3 ether, deadline);
        ThreadPerkEscrow e = _create(asker, qid, 3 ether, deadline);
        assertEq(address(e), predicted);
    }

    function test_DuplicateQuestionBySameAskerReverts() public {
        vm.prank(asker);
        vm.expectRevert(abi.encodeWithSelector(ThreadPerkFactory.AlreadyFunded.selector, address(escrow)));
        factory.createQuestion{value: 1 ether}(QID, deadline);
    }

    function test_DifferentAskerCanReuseQuestionId() public {
        ThreadPerkEscrow e2 = _create(other, QID, 2 ether, deadline);
        assertTrue(address(e2) != address(escrow));
        assertEq(e2.owner(), other);
        assertEq(factory.escrowOf(other, QID), address(e2));
        assertEq(factory.escrowOf(asker, QID), address(escrow));
    }

    function test_ZeroValueReverts() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.ZeroAmount.selector);
        factory.createQuestion{value: 0}(keccak256("z"), deadline);
    }

    function test_PastDeadlineReverts() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidDeadline.selector);
        factory.createQuestion{value: 1 ether}(keccak256("p"), uint64(block.timestamp - 1));
    }

    function test_DeadlineEqualNowReverts() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidDeadline.selector);
        factory.createQuestion{value: 1 ether}(keccak256("p"), uint64(block.timestamp));
    }

    function test_FailedCreateDoesNotRecordEscrow() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.ZeroAmount.selector);
        factory.createQuestion{value: 0}(keccak256("z"), deadline);
        assertEq(factory.escrowOf(asker, keccak256("z")), address(0));
    }

    // ---------- award: happy paths ----------

    function test_DigestMatchesIndependentEip712() public view {
        assertEq(escrow.answerDigest(AID, TXT, author), _digest(address(escrow), AID, TXT, author));
    }

    function test_AwardPaysEoaAuthorFullAmount() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        uint256 before_ = author.balance;
        vm.expectEmit(true, true, true, true, address(escrow));
        emit Awarded(QID, AID, author, TXT, AMOUNT);
        _award(author, sig);
        assertEq(author.balance, before_ + AMOUNT);
        assertEq(address(escrow).balance, 0);
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Awarded));
        assertFalse(escrow.isAnswerWindowOpen());
        assertFalse(escrow.isRefundable());
    }

    function test_AwardPaysErc1271SmartWalletAuthor() public {
        MockWallet1271 w = new MockWallet1271(bytes32(0));
        w.setDigest(_digest(address(escrow), AID, TXT, address(w)));
        _award(address(w), hex"1234");
        assertEq(address(w).balance, AMOUNT);
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Awarded));
    }

    function test_Erc1271WalletWithWrongDigestRejected() public {
        MockWallet1271 w = new MockWallet1271(keccak256("something else"));
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, TXT, address(w), hex"1234");
    }

    // ---------- award: reverts ----------

    function test_AwardByNonOwnerReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.prank(stranger);
        vm.expectRevert(ThreadPerkEscrow.NotOwner.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_AwardByAuthorHimselfReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.prank(author);
        vm.expectRevert(ThreadPerkEscrow.NotOwner.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_AwardAtDeadlineReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.warp(deadline);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.DeadlinePassed.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_AwardAfterDeadlineReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.warp(uint256(deadline) + 1 days);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.DeadlinePassed.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_AwardOneSecondBeforeDeadlineSucceeds() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.warp(uint256(deadline) - 1);
        _award(author, sig);
        assertEq(author.balance, AMOUNT);
    }

    function test_AwardToOwnerReverts() public {
        (address o, uint256 opk) = makeAddrAndKey("ownerKey");
        vm.deal(o, 10 ether);
        ThreadPerkEscrow e = _create(o, keccak256("own"), 1 ether, deadline);
        bytes memory sig = _sign(opk, _digest(address(e), AID, TXT, o));
        vm.prank(o);
        vm.expectRevert(ThreadPerkEscrow.InvalidRecipient.selector);
        e.award(AID, TXT, o, sig);
    }

    function test_AwardToZeroAddressReverts() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidRecipient.selector);
        escrow.award(AID, TXT, address(0), hex"");
    }

    function test_WrongSignerReverts() public {
        bytes memory sig = _sigFor(address(escrow), author2Pk, author);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_TamperedTextHashReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, keccak256("tampered"), author, sig);
    }

    function test_TamperedAnswerIdReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(keccak256("other-answer"), TXT, author, sig);
    }

    function test_SignatureBoundToAuthorAddress() public {
        // author signed for themselves; cannot redirect to author2
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, TXT, author2, sig);
    }

    function test_CrossEscrowReplayReverts() public {
        ThreadPerkEscrow e2 = _create(asker, keccak256("question-2"), 4 ether, deadline);
        bytes memory sigForE2 = _sigFor(address(e2), authorPk, author);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, TXT, author, sigForE2);
        // still valid on its intended escrow
        vm.prank(asker);
        e2.award(AID, TXT, author, sigForE2);
        assertEq(author.balance, 4 ether);
    }

    function test_SignatureForDifferentChainIdReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.chainId(block.chainid + 1);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidAnswerSignature.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_SecondAwardReverts() public {
        _award(author, _sigFor(address(escrow), authorPk, author));
        bytes memory sig2 = _sigFor(address(escrow), author2Pk, author2);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.AlreadySettled.selector);
        escrow.award(AID, TXT, author2, sig2);
    }

    // ---------- refund ----------

    function test_RefundBeforeDeadlineReverts() public {
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.DeadlineNotReached.selector);
        escrow.refund();
        vm.warp(uint256(deadline) - 1);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.DeadlineNotReached.selector);
        escrow.refund();
    }

    function test_RefundAtDeadlineReturnsFullAmount() public {
        vm.warp(deadline);
        assertTrue(escrow.isRefundable());
        uint256 before_ = asker.balance;
        vm.expectEmit(true, true, false, true, address(escrow));
        emit Refunded(QID, asker, AMOUNT);
        vm.prank(asker);
        escrow.refund();
        assertEq(asker.balance, before_ + AMOUNT);
        assertEq(address(escrow).balance, 0);
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Refunded));
        assertFalse(escrow.isRefundable());
    }

    function test_RefundByNonOwnerReverts() public {
        vm.warp(deadline);
        vm.prank(stranger);
        vm.expectRevert(ThreadPerkEscrow.NotOwner.selector);
        escrow.refund();
    }

    function test_SecondRefundReverts() public {
        vm.warp(deadline);
        vm.startPrank(asker);
        escrow.refund();
        vm.expectRevert(ThreadPerkEscrow.AlreadySettled.selector);
        escrow.refund();
        vm.stopPrank();
    }

    function test_RefundThenAwardReverts() public {
        bytes memory sig = _sigFor(address(escrow), authorPk, author);
        vm.warp(deadline);
        vm.prank(asker);
        escrow.refund();
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.AlreadySettled.selector);
        escrow.award(AID, TXT, author, sig);
    }

    function test_AwardThenRefundReverts() public {
        _award(author, _sigFor(address(escrow), authorPk, author));
        vm.warp(deadline);
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.AlreadySettled.selector);
        escrow.refund();
        assertEq(author.balance, AMOUNT);
    }

    // ---------- failing recipient ----------

    function test_RevertingRecipientLeavesEscrowFundedThenOtherAuthorPaid() public {
        RevertingRecipient bad = new RevertingRecipient();
        vm.prank(asker);
        vm.expectRevert(); // TransferFailed (receive's own revert is not bubbled)
        escrow.award(AID, TXT, address(bad), hex"01");
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Funded));
        assertEq(address(escrow).balance, AMOUNT);
        assertEq(address(bad).balance, 0);

        _award(author, _sigFor(address(escrow), authorPk, author));
        assertEq(author.balance, AMOUNT);
        assertEq(uint8(escrow.status()), uint8(ThreadPerkEscrow.Status.Awarded));
    }

    function test_RevertingRecipientRevertsWithTransferFailed() public {
        RevertingRecipient bad = new RevertingRecipient();
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.TransferFailed.selector);
        escrow.award(AID, TXT, address(bad), hex"01");
    }

    // ---------- direct ETH ----------

    function test_EscrowRejectsDirectEth() public {
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        (bool ok,) = address(escrow).call{value: 1 ether}("");
        assertFalse(ok);
        assertEq(address(escrow).balance, AMOUNT);
        vm.prank(stranger);
        (ok,) = address(escrow).call{value: 1 ether}(hex"deadbeef");
        assertFalse(ok);
        assertEq(address(escrow).balance, AMOUNT);
    }

    // ---------- isolation ----------

    function test_TwoEscrowsHoldIndependentBalances() public {
        ThreadPerkEscrow e2 = _create(other, keccak256("q2"), 9 ether, deadline + 1 days);
        assertEq(address(escrow).balance, AMOUNT);
        assertEq(address(e2).balance, 9 ether);

        _award(author, _sigFor(address(escrow), authorPk, author));
        assertEq(address(escrow).balance, 0);
        assertEq(address(e2).balance, 9 ether);
        assertEq(uint8(e2.status()), uint8(ThreadPerkEscrow.Status.Funded));

        vm.warp(uint256(deadline) + 1 days);
        uint256 before_ = other.balance;
        vm.prank(other);
        e2.refund();
        assertEq(other.balance, before_ + 9 ether);
        assertEq(author.balance, AMOUNT);
    }

    function test_OtherAskerCannotSettleMyEscrow() public {
        vm.warp(deadline);
        vm.prank(other);
        vm.expectRevert(ThreadPerkEscrow.NotOwner.selector);
        escrow.refund();
    }

    // ---------- fuzz ----------

    function testFuzz_CreateAndAward(uint256 amt, uint64 dl, bytes32 qid, bytes32 aid, bytes32 txt) public {
        amt = bound(amt, 1, 1_000_000 ether);
        dl = uint64(bound(dl, block.timestamp + 1, type(uint64).max));
        vm.assume(qid != QID);
        ThreadPerkEscrow e = _create(asker, qid, amt, dl);
        assertEq(address(e).balance, amt);
        assertEq(e.amount(), amt);
        assertEq(e.deadline(), dl);
        assertEq(factory.escrowOf(asker, qid), address(e));

        bytes memory sig = _sign(authorPk, _digest(address(e), aid, txt, author));
        uint256 before_ = author.balance;
        vm.prank(asker);
        e.award(aid, txt, author, sig);
        assertEq(author.balance, before_ + amt);
        assertEq(address(e).balance, 0);
    }

    function testFuzz_RefundOnlyAtOrAfterDeadline(uint256 amt, uint64 dl, uint256 t) public {
        amt = bound(amt, 1, 1_000_000 ether);
        dl = uint64(bound(dl, block.timestamp + 1, type(uint64).max - 1));
        ThreadPerkEscrow e = _create(asker, keccak256("fz"), amt, dl);
        t = bound(t, block.timestamp, uint256(dl) + 365 days);
        vm.warp(t);
        uint256 before_ = asker.balance;
        vm.prank(asker);
        if (t < dl) {
            vm.expectRevert(ThreadPerkEscrow.DeadlineNotReached.selector);
            e.refund();
            assertEq(address(e).balance, amt);
        } else {
            e.refund();
            assertEq(asker.balance, before_ + amt);
        }
    }

    function testFuzz_AwardOnlyBeforeDeadline(uint64 dl, uint256 t) public {
        dl = uint64(bound(dl, block.timestamp + 1, type(uint64).max - 1));
        ThreadPerkEscrow e = _create(asker, keccak256("fz2"), 1 ether, dl);
        t = bound(t, block.timestamp, uint256(dl) + 365 days);
        vm.warp(t);
        bytes memory sig = _sign(authorPk, _digest(address(e), AID, TXT, author));
        vm.prank(asker);
        if (t >= dl) {
            vm.expectRevert(ThreadPerkEscrow.DeadlinePassed.selector);
            e.award(AID, TXT, author, sig);
        } else {
            e.award(AID, TXT, author, sig);
            assertEq(author.balance, 1 ether);
        }
    }

    function testFuzz_PastDeadlineAlwaysReverts(uint64 dl) public {
        dl = uint64(bound(dl, 0, block.timestamp));
        vm.prank(asker);
        vm.expectRevert(ThreadPerkEscrow.InvalidDeadline.selector);
        factory.createQuestion{value: 1 ether}(keccak256("pd"), dl);
    }
}
