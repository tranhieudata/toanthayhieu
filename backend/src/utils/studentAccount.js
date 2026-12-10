const pendingStudentFields = { isActive: false, awaitingApproval: true };

function studentAccountRestriction(user) {
  if (user?.role !== 'student') return null;
  if (user.awaitingApproval) return 'ACCOUNT_PENDING_APPROVAL';
  if (!user.isActive) return 'ACCOUNT_LOCKED';
  return null;
}

module.exports = { pendingStudentFields, studentAccountRestriction };
