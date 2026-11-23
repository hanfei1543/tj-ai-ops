// ACK 适配器错误类型（独立小模块，避免与纯逻辑 core 形成循环依赖）。
export class PoAckError extends Error {
  constructor(code, message, detail = {}) {
    super(message)
    this.name = 'PoAckError'
    this.code = code
    this.detail = detail
  }
}
