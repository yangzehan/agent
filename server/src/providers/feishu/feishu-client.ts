export type FeishuClientConfig = {
  appId?: string;
  appSecret?: string;
  apiBase?: string;
};

export function normalizeFeishuClientConfig(config: Record<string, unknown>): FeishuClientConfig {
  return {
    appId:
      (typeof config.appId === "string" ? config.appId : undefined) ||
      (typeof config.feishuAppId === "string" ? config.feishuAppId : undefined),
    appSecret:
      (typeof config.appSecret === "string" ? config.appSecret : undefined) ||
      (typeof config.feishuAppSecret === "string" ? config.feishuAppSecret : undefined),
    apiBase:
      (typeof config.apiBase === "string" ? config.apiBase : undefined) ||
      (typeof config.feishuApiBase === "string" ? config.feishuApiBase : undefined),
  };
}

type TenantAccessTokenResponse = {
  code?: number;
  expire?: number;
  msg?: string;
  tenant_access_token?: string;
};

function readConfigString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export class FeishuClient {
  private cachedToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(
    private readonly config: FeishuClientConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  resetTokenCache() {
    this.cachedToken = null;
    this.tokenExpiresAt = 0;
  }

  async getTenantAccessToken() {
    const now = Date.now();
    if (this.cachedToken && now < this.tokenExpiresAt - 60_000) {
      return {
        token: this.cachedToken,
        expiresAt: this.tokenExpiresAt,
      };
    }

    const response = await this.fetchImpl(`${this.getApiBase()}/auth/v3/tenant_access_token/internal`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        app_id: readConfigString(this.config.appId),
        app_secret: readConfigString(this.config.appSecret),
      }),
    });

    const payload = (await response.json()) as TenantAccessTokenResponse;
    if (!response.ok || payload.code !== 0 || !payload.tenant_access_token) {
      throw new Error(payload.msg || "Failed to fetch tenant access token");
    }

    this.cachedToken = payload.tenant_access_token;
    this.tokenExpiresAt = now + (payload.expire ?? 0) * 1000;

    return {
      token: this.cachedToken,
      expiresAt: this.tokenExpiresAt,
    };
  }

  async request<TResponse>(pathname: string, init: RequestInit = {}): Promise<TResponse> {
    const { token } = await this.getTenantAccessToken();
    const response = await this.fetchImpl(`${this.getApiBase()}${pathname}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
        ...(init.headers ?? {}),
      },
    });

    const payload = (await response.json()) as TResponse & { code?: number; msg?: string };
    if (!response.ok || (typeof payload === "object" && payload && "code" in payload && payload.code !== 0)) {
      throw new Error((payload as { msg?: string }).msg || `Feishu request failed: ${pathname}`);
    }

    return payload;
  }

  private getApiBase() {
    return readConfigString(this.config.apiBase) || "https://open.feishu.cn/open-apis";
  }
}
