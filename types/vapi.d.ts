enum MessageTypeEnum {
  TRANSCRIPT = "transcript",
  FUNCTION_CALL = "function-call",
  FUNCTION_CALL_RESULT = "function-call-result",
  ADD_MESSAGE = "add-message",
  STATUS_UPDATE = "status-update",
}

enum MessageRoleEnum {
  USER = "user",
  SYSTEM = "system",
  ASSISTANT = "assistant",
}

enum TranscriptMessageTypeEnum {
  PARTIAL = "partial",
  FINAL = "final",
}

interface BaseMessage {
  type: MessageTypeEnum;
}

interface TranscriptMessage extends BaseMessage {
  type: MessageTypeEnum.TRANSCRIPT;
  role: MessageRoleEnum;
  transcriptType: TranscriptMessageTypeEnum;
  transcript: string;
}

interface FunctionCallMessage extends BaseMessage {
  type: MessageTypeEnum.FUNCTION_CALL;
  functionCall: {
    name: string;
    parameters: unknown;
  };
}

interface FunctionCallResultMessage extends BaseMessage {
  type: MessageTypeEnum.FUNCTION_CALL_RESULT;
  functionCallResult: {
    forwardToClientEnabled?: boolean;
    result: unknown;
    [a: string]: unknown;
  };
}

/**
 * The only message that says *why* a call ended.
 *
 * Without it every failure — a dead LLM key, an exhausted voice quota, a mic
 * the browser never handed over — reaches the client as the same opaque Daily
 * "Meeting ended due to ejection".
 */
interface StatusUpdateMessage extends BaseMessage {
  type: MessageTypeEnum.STATUS_UPDATE;
  status: "queued" | "ringing" | "in-progress" | "forwarding" | "ended";
  /** Present on `status: "ended"`, e.g. "pipeline-error-openai-llm-failed". */
  endedReason?: string;
}

type Message =
  | TranscriptMessage
  | FunctionCallMessage
  | FunctionCallResultMessage
  | StatusUpdateMessage;
