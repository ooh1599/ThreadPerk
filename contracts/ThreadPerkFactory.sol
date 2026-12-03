// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ThreadPerkEscrow} from "./ThreadPerkEscrow.sol";

/// @title ThreadPerkFactory
/// @notice Creates isolated native-USDC question escrows without platform privileges or fees.
contract ThreadPerkFactory {
    mapping(address asker => mapping(bytes32 questionId => address escrow)) public escrowOf;

    error AlreadyFunded(address escrow);

    event QuestionFunded(
        address indexed asker,
        bytes32 indexed questionId,
        address indexed escrow,
        uint256 amount,
        uint64 deadline
    );

    /// @notice Funds a question exactly once per asker and question identifier.
    /// @param questionId The asker's question identifier.
    /// @param deadline The exclusive award deadline, in Unix seconds.
    /// @return escrow The newly funded question escrow.
    function createQuestion(bytes32 questionId, uint64 deadline)
        external
        payable
        returns (address escrow)
    {
        address existing = escrowOf[msg.sender][questionId];
        if (existing != address(0)) revert AlreadyFunded(existing);

        escrow = address(new ThreadPerkEscrow{value: msg.value}(msg.sender, questionId, deadline));
        escrowOf[msg.sender][questionId] = escrow;
        emit QuestionFunded(msg.sender, questionId, escrow, msg.value, deadline);
        return escrow;
    }
}
