// 功能开关（上线前冻结口径，改这里就等于改业务边界，需独立授权）
//
// GR：只允许内部 Excel 导出，正式 push/post 到 IRS 不启用。
// 合并单推送：永久冻结（见 lib/core/push-policy.js，与后端推送器同源规则）。

/** GR 正式 push/post 开关：false = 永不启用，只出内部 Excel */
export const GR_PUSH_POST_ENABLED = false
