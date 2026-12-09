export function supportRoleLabel(role) {
  if (role === 'facilitator') return '制作管理中';
  if (role === 'co_manager') return '共同管理中';
  if (role === 'helper' || role === 'supporter') return 'お手伝い中';
  return '';
}

export function canFinalizeBookAsSupportRole(role) {
  return canPayForBookAsSupportRole(role) || role === 'helper' || role === 'supporter';
}

export function canPayForBookAsSupportRole(role) {
  return role === 'facilitator' || role === 'co_manager';
}
