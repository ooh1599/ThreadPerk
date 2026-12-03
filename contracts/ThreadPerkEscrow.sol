// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// @title ThreadPerkEscrow
/// @notice Holds one question's bounty in 18-decimal native USDC on Arc.
contract ThreadPerkEscrow is EIP712 {
    enum Status {
        Funded,
        Awarded,
        Refunded
    }

    address public immutable factory;
    address public immutable owner;
    bytes32 public immutable questionId;
    uint256 public immutable amount;
    uint64 public immutable deadline;
    Status public status;

    bytes32 public constant ANSWER_TYPEHASH =
        keccak256("Answer(bytes32 answerId,bytes32 textHash,address author)");

    error InvalidOwner();
    error ZeroAmount();
    error InvalidDeadline();
    error NotOwner();
    error AlreadySettled();
    error DeadlinePassed();
    error InvalidRecipient();
    error InvalidAnswerSignature();
    error TransferFailed();
    error DeadlineNotReached();

    event Awarded(
        bytes32 indexed questionId,
        bytes32 indexed answerId,
        address indexed author,
        bytes32 textHash,
        uint256 amount
    );
    event Refunded(bytes32 indexed questionId, address indexed owner, uint256 amount);

    /// @notice Funds a question with native USDC and permanently assigns its asker.
    /// @param owner_ The asker who can award or refund the bounty.
    /// @param questionId_ The question identifier.
    /// @param deadline_ The exclusive award deadline, in Unix seconds.
    constructor(address owner_, bytes32 questionId_, uint64 deadline_)
        payable
        EIP712("ThreadPerk", "1")
    {
        if (owner_ == address(0)) revert InvalidOwner();
        if (msg.value == 0) revert ZeroAmount();
        if (deadline_ <= block.timestamp) revert InvalidDeadline();

        factory = msg.sender;
        owner = owner_;
        questionId = questionId_;
        amount = msg.value;
        deadline = deadline_;
        status = Status.Funded;
    }

    /// @notice Returns the answer digest bound to this escrow and the current chain.
    /// @param answerId The answer identifier.
    /// @param textHash The hash of the answer text.
    /// @param author The answer's signing author and payment recipient.
    /// @return The EIP-712 digest to sign.
    function answerDigest(bytes32 answerId, bytes32 textHash, address author)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(ANSWER_TYPEHASH, answerId, textHash, author))
        );
    }

    /// @notice Awards the full bounty to an author with a valid EOA or ERC-1271 signature.
    /// @param answerId The selected answer identifier.
    /// @param textHash The hash of the selected answer text.
    /// @param author The signing author and payment recipient, distinct from the asker.
    /// @param signature The author's signature over the answer digest.
    function award(bytes32 answerId, bytes32 textHash, address author, bytes calldata signature)
        external
    {
        if (msg.sender != owner) revert NotOwner();
        if (status != Status.Funded) revert AlreadySettled();
        if (block.timestamp >= deadline) revert DeadlinePassed();
        if (author == address(0) || author == owner) revert InvalidRecipient();
        if (!SignatureChecker.isValidSignatureNow(author, answerDigest(answerId, textHash, author), signature)) {
            revert InvalidAnswerSignature();
        }

        status = Status.Awarded;
        emit Awarded(questionId, answerId, author, textHash, amount);
        (bool success,) = author.call{value: amount}("");
        if (!success) revert TransferFailed();
    }

    /// @notice Returns the full bounty to the asker once the deadline is reached.
    function refund() external {
        if (msg.sender != owner) revert NotOwner();
        if (status != Status.Funded) revert AlreadySettled();
        if (block.timestamp < deadline) revert DeadlineNotReached();

        status = Status.Refunded;
        emit Refunded(questionId, owner, amount);
        (bool success,) = owner.call{value: amount}("");
        if (!success) revert TransferFailed();
    }

    /// @notice Returns whether this question can still be awarded.
    function isAnswerWindowOpen() external view returns (bool) {
        return status == Status.Funded && block.timestamp < deadline;
    }

    /// @notice Returns whether the asker can refund this question.
    function isRefundable() external view returns (bool) {
        return status == Status.Funded && block.timestamp >= deadline;
    }
}
