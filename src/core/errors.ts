export class AgentKitError extends Error {
  public readonly code: string;

  public readonly recoverable: boolean;

  public constructor(code: string, message: string, recoverable = false) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.recoverable = recoverable;
  }
}

export class ValidationError extends AgentKitError {
  public constructor(message: string) {
    super("VALIDATION_ERROR", message, false);
  }
}

export class PermissionError extends AgentKitError {
  public constructor(message: string) {
    super("PERMISSION_DENIED", message, false);
  }
}

export class TimeoutError extends AgentKitError {
  public constructor(message: string) {
    super("TIMEOUT", message, true);
  }
}

export class TaskNotFoundError extends AgentKitError {
  public constructor(taskId: string) {
    super("TASK_NOT_FOUND", `Task "${taskId}" was not found.`, false);
  }
}

export class InvalidTaskStateError extends AgentKitError {
  public constructor(message: string) {
    super("INVALID_TASK_STATE", message, false);
  }
}

export class ProviderError extends AgentKitError {
  public constructor(message: string, recoverable = true) {
    super("PROVIDER_ERROR", message, recoverable);
  }
}
