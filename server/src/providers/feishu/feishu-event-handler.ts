export type FeishuEventPayload = Record<string, unknown>;

export type FeishuEventHandler = (event: FeishuEventPayload) => Promise<void> | void;

export const noopFeishuEventHandler: FeishuEventHandler = async () => undefined;
