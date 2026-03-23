import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, useNavigate, useOutlet, useParams } from "react-router-dom";
import { FieldBlock } from "../components/common/FieldBlock";
import { NoticeBanner } from "../components/common/NoticeBanner";
import { SectionCard } from "../components/common/SectionCard";
import { StatusBadge } from "../components/common/StatusBadge";
import { useI18n } from "../app/i18n";
import {
  checkProviderInstance,
  deleteProviderInstance,
  duplicateProviderInstance,
  getCodexSessions,
  getProviderBindings,
  getProviderInstance,
  startProviderInstance,
  stopProviderInstance,
  updateProviderBindings,
  updateProviderInstance,
} from "../lib/api";
import type { CodexSessionSummary } from "../lib/types";

type InstanceDraft = {
  name: string;
  appId: string;
  appSecret: string;
  bin: string;
  workdir: string;
  model: string;
  sandbox: string;
  approvalPolicy: string;
  skipGitCheck: boolean;
  promptPrefix: string;
  extraArgsText: string;
};

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function booleanValue(value: unknown, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }

  return fallback;
}

function extraArgsTextFromConfig(config: Record<string, unknown>) {
  if (Array.isArray(config.extraArgs)) {
    return config.extraArgs.map((part) => String(part)).join(" ");
  }

  return stringValue(config.extraArgsText ?? config.codexExtraArgsText ?? config.codexExtraArgs);
}

function translatedTemplate(template: string, replacements: Record<string, string | number>) {
  return Object.entries(replacements).reduce(
    (value, [key, replacement]) => value.replaceAll(`{${key}}`, String(replacement)),
    template,
  );
}

function formatSessionOptionLabel(session: CodexSessionSummary) {
  const raw = session.summary || session.title || session.label || session.id;
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length <= 88) {
    return normalized;
  }

  return `${normalized.slice(0, 87).trimEnd()}…`;
}

export function ProviderInstanceLayout() {
  const { providerId = "feishu", instanceId = "" } = useParams();
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<InstanceDraft>({
    name: "",
    appId: "",
    appSecret: "",
    bin: "",
    workdir: "",
    model: "",
    sandbox: "workspace-write",
    approvalPolicy: "never",
    skipGitCheck: true,
    promptPrefix: "",
    extraArgsText: "",
  });
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [checkResult, setCheckResult] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const instanceQuery = useQuery({
    queryKey: ["provider", providerId, "instance", instanceId],
    queryFn: () => getProviderInstance(providerId, instanceId),
    enabled: Boolean(instanceId),
  });
  const bindingsQuery = useQuery({
    queryKey: ["provider", providerId, "instance", instanceId, "bindings"],
    queryFn: () => getProviderBindings(providerId, instanceId),
    enabled: Boolean(instanceId),
  });
  const sessionsQuery = useQuery({
    queryKey: ["codex", "sessions"],
    queryFn: getCodexSessions,
  });

  useEffect(() => {
    const instance = instanceQuery.data?.instance;
    if (!instance) {
      return;
    }

    setDraft({
      name: instance.name,
      appId: stringValue(instance.config.appId),
      appSecret: stringValue(instance.config.appSecret),
      bin: stringValue(instance.config.bin),
      workdir: stringValue(instance.config.workdir),
      model: stringValue(instance.config.model ?? instance.config.codexModel),
      sandbox: stringValue(instance.config.sandbox ?? instance.config.codexSandbox) || "workspace-write",
      approvalPolicy: stringValue(instance.config.approvalPolicy ?? instance.config.codexApprovalPolicy) || "never",
      skipGitCheck: booleanValue(instance.config.skipGitCheck ?? instance.config.codexSkipGitCheck, true),
      promptPrefix: stringValue(instance.config.promptPrefix ?? instance.config.codexPromptPrefix),
      extraArgsText: extraArgsTextFromConfig(instance.config),
    });
  }, [instanceQuery.data?.instance]);

  useEffect(() => {
    setSelectedSessionId(bindingsQuery.data?.bindings?.codexSessionId ?? "");
  }, [bindingsQuery.data?.bindings?.codexSessionId]);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateProviderInstance(providerId, instanceId, {
        name: draft.name,
        config: {
          appId: draft.appId,
          appSecret: draft.appSecret,
          bin: draft.bin,
          workdir: draft.workdir,
          model: draft.model,
          sandbox: draft.sandbox,
          approvalPolicy: draft.approvalPolicy,
          skipGitCheck: draft.skipGitCheck,
          promptPrefix: draft.promptPrefix,
          extraArgsText: draft.extraArgsText,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId] });
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
      setFeedback({ tone: "success", message: t("instance.feedback.configSaved") });
    },
    onError: (error) => {
      setFeedback({
        tone: "error",
        message: translatedTemplate(t("instance.feedback.actionFailed"), {
          message: error instanceof Error ? error.message : String(error),
        }),
      });
    },
  });

  const bindingMutation = useMutation({
    mutationFn: async () => {
      const current = bindingsQuery.data?.bindings?.codexSessionId ?? "";
      if (current && selectedSessionId && current !== selectedSessionId) {
        const confirmed = window.confirm(t("instance.codexSession.warning"));
        if (!confirmed) {
          return null;
        }
      }

      return updateProviderBindings(providerId, instanceId, {
        codexSessionId: selectedSessionId || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId] });
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId, "bindings"] });
      setFeedback({ tone: "success", message: t("instance.feedback.bindingSaved") });
    },
    onError: (error) => {
      setFeedback({
        tone: "error",
        message: translatedTemplate(t("instance.feedback.actionFailed"), {
          message: error instanceof Error ? error.message : String(error),
        }),
      });
    },
  });

  const actionMutations = {
    start: useMutation({
      mutationFn: () => startProviderInstance(providerId, instanceId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId] });
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
        setFeedback({
          tone: "success",
          message: translatedTemplate(t("instance.feedback.started"), { name: instanceQuery.data?.instance.name ?? instanceId }),
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: translatedTemplate(t("instance.feedback.actionFailed"), {
            message: error instanceof Error ? error.message : String(error),
          }),
        });
      },
    }),
    stop: useMutation({
      mutationFn: () => stopProviderInstance(providerId, instanceId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId] });
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
        setFeedback({
          tone: "warning",
          message: translatedTemplate(t("instance.feedback.stopped"), { name: instanceQuery.data?.instance.name ?? instanceId }),
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: translatedTemplate(t("instance.feedback.actionFailed"), {
            message: error instanceof Error ? error.message : String(error),
          }),
        });
      },
    }),
    check: useMutation({
      mutationFn: () => checkProviderInstance(providerId, instanceId),
      onSuccess: (result) => {
        setCheckResult(JSON.stringify(result.checks, null, 2));
        setFeedback({
          tone: result.checks.codex.ok && result.checks.feishu.ok ? "success" : "warning",
          message: translatedTemplate(
            t(result.checks.codex.ok && result.checks.feishu.ok ? "instance.feedback.checkCompleted" : "instance.feedback.checkFailed"),
            { name: instanceQuery.data?.instance.name ?? instanceId },
          ),
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: translatedTemplate(t("instance.feedback.actionFailed"), {
            message: error instanceof Error ? error.message : String(error),
          }),
        });
      },
    }),
    duplicate: useMutation({
      mutationFn: () => duplicateProviderInstance(providerId, instanceId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
        setFeedback({
          tone: "success",
          message: translatedTemplate(t("instance.feedback.duplicated"), { name: instanceQuery.data?.instance.name ?? instanceId }),
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: translatedTemplate(t("instance.feedback.actionFailed"), {
            message: error instanceof Error ? error.message : String(error),
          }),
        });
      },
    }),
    remove: useMutation({
      mutationFn: () => deleteProviderInstance(providerId, instanceId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
        setFeedback({
          tone: "warning",
          message: translatedTemplate(t("instance.feedback.deleted"), { name: instanceQuery.data?.instance.name ?? instanceId }),
        });
        navigate(`/providers/${providerId}`);
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: translatedTemplate(t("instance.feedback.actionFailed"), {
            message: error instanceof Error ? error.message : String(error),
          }),
        });
      },
    }),
  };

  const sessionOptions = useMemo(() => {
    return sessionsQuery.data?.ok ? sessionsQuery.data.sessions : [];
  }, [sessionsQuery.data]);
  const outlet = useOutlet();

  if (!instanceQuery.data) {
    return <section className="section-card">{t("instance.loading")}</section>;
  }

  const { instance, runtime } = instanceQuery.data;
  const currentSession = sessionOptions.find((session) => session.id === (bindingsQuery.data?.bindings?.codexSessionId ?? ""));
  const currentSessionLabel = currentSession ? formatSessionOptionLabel(currentSession) : bindingsQuery.data?.bindings?.codexSessionId ?? "";
  const bindingChanged =
    (bindingsQuery.data?.bindings?.codexSessionId ?? "") !== selectedSessionId &&
    Boolean(bindingsQuery.data?.bindings?.codexSessionId) &&
    Boolean(selectedSessionId);

  return (
    <section className="page-stack">
      <div className="page-hero">
        <p className="eyebrow">{providerId}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="page-title !m-0">{instance.name}</h2>
          <StatusBadge tone={runtime.connected ? "online" : runtime.lastError ? "warning" : "idle"}>
            {runtime.connected ? t("instance.status.online") : runtime.lastError ? t("instance.status.warning") : t("instance.status.idle")}
          </StatusBadge>
        </div>
        <p className="page-copy">
          {translatedTemplate(t("instance.runtimeQueued"), { count: runtime.queuedSessions })}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <NavLink
          to={`/providers/${providerId}/${instanceId}`}
          end
          className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
        >
          {t("instance.overview")}
        </NavLink>
        <NavLink
          to={`/providers/${providerId}/${instanceId}/chat`}
          className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
        >
          {t("instance.chat")}
        </NavLink>
        <NavLink
          to={`/providers/${providerId}/${instanceId}/history`}
          className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
        >
          {t("instance.history")}
        </NavLink>
      </div>
      {feedback ? <NoticeBanner tone={feedback.tone} message={feedback.message} /> : null}

      {!outlet ? (
        <>
      <SectionCard title={t("instance.configuration")} description={t("instance.configuration.description")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <FieldBlock label={t("instance.field.instanceName")} help={t("instance.field.instanceName.help")}>
            <input
              aria-label={t("instance.field.instanceName")}
              value={draft.name}
              onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.appId")}>
            <input
              aria-label={t("instance.field.appId")}
              value={draft.appId}
              onChange={(event) => setDraft((value) => ({ ...value, appId: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.appSecret")}>
            <input
              aria-label={t("instance.field.appSecret")}
              value={draft.appSecret}
              onChange={(event) => setDraft((value) => ({ ...value, appSecret: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.bin")}>
            <input
              aria-label={t("instance.field.bin")}
              value={draft.bin}
              onChange={(event) => setDraft((value) => ({ ...value, bin: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.workdir")} help={t("instance.field.workdir.help")}>
            <input
              aria-label={t("instance.field.workdir")}
              value={draft.workdir}
              onChange={(event) => setDraft((value) => ({ ...value, workdir: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.model")}>
            <input
              aria-label={t("instance.field.model")}
              value={draft.model}
              onChange={(event) => setDraft((value) => ({ ...value, model: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.sandbox")}>
            <input
              aria-label={t("instance.field.sandbox")}
              value={draft.sandbox}
              onChange={(event) => setDraft((value) => ({ ...value, sandbox: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.approvalPolicy")}>
            <input
              aria-label={t("instance.field.approvalPolicy")}
              value={draft.approvalPolicy}
              onChange={(event) => setDraft((value) => ({ ...value, approvalPolicy: event.target.value }))}
              className="input w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.skipGitCheck")}>
            <input
              aria-label={t("instance.field.skipGitCheck")}
              type="checkbox"
              checked={draft.skipGitCheck}
              onChange={(event) => setDraft((value) => ({ ...value, skipGitCheck: event.target.checked }))}
              className="h-4 w-4 rounded border border-[color:var(--border)] bg-[color:var(--panel-strong)]"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.promptPrefix")}>
            <textarea
              aria-label={t("instance.field.promptPrefix")}
              value={draft.promptPrefix}
              onChange={(event) => setDraft((value) => ({ ...value, promptPrefix: event.target.value }))}
              className="input min-h-28 w-full min-w-0"
            />
          </FieldBlock>
          <FieldBlock label={t("instance.field.extraArgs")}>
            <textarea
              aria-label={t("instance.field.extraArgs")}
              value={draft.extraArgsText}
              onChange={(event) => setDraft((value) => ({ ...value, extraArgsText: event.target.value }))}
              className="input min-h-28 w-full min-w-0"
            />
          </FieldBlock>
        </div>
        <div className="mt-5">
          <button type="button" onClick={() => saveMutation.mutate()} className="button button-secondary">
            {t("instance.saveConfig")}
          </button>
        </div>
      </SectionCard>

      <SectionCard title={t("instance.bindings")} description={t("instance.codexSession.help")}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <FieldBlock label={t("instance.codexSession")}>
            <select
              aria-label={t("instance.codexSession")}
              value={selectedSessionId}
              onChange={(event) => setSelectedSessionId(event.target.value)}
              className="input w-full min-w-0"
            >
              <option value="">{t("instance.codexSession.auto")}</option>
              {sessionOptions.map((session) => (
                <option key={session.id} value={session.id}>
                  {formatSessionOptionLabel(session)}
                </option>
              ))}
            </select>
          </FieldBlock>
          <div className="flex items-end">
            <button type="button" onClick={() => bindingMutation.mutate()} className="button button-secondary">
              {t("instance.saveBinding")}
            </button>
          </div>
        </div>
        <div className="mt-4 rounded-[18px] border border-[color:var(--border)] bg-[color:var(--panel-strong)] px-4 py-3 text-sm text-[color:var(--muted)]">
          <p className="m-0 font-medium text-[color:var(--text)]">{t("instance.codexSession.current")}</p>
          <p className="m-0 mt-2 break-all" title={currentSessionLabel}>
            {currentSessionLabel || t("instance.codexSession.pending")}
          </p>
        </div>
        {bindingChanged ? <p className="mt-4 text-sm text-amber-200">{t("instance.codexSession.warning")}</p> : null}
      </SectionCard>

      <SectionCard title={t("instance.operations")} description={t("instance.operations.description")}>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => actionMutations.start.mutate()} className="button">{t("instance.start")}</button>
          <button type="button" onClick={() => actionMutations.stop.mutate()} className="button">{t("instance.stop")}</button>
          <button type="button" onClick={() => actionMutations.check.mutate()} className="button">{t("instance.check")}</button>
          <button type="button" onClick={() => actionMutations.duplicate.mutate()} className="button">{t("instance.copy")}</button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t("instance.deleteConfirm"))) {
                actionMutations.remove.mutate();
              }
            }}
            className="button"
          >
            {t("instance.delete")}
          </button>
        </div>
        {checkResult ? (
          <pre className="mt-5 overflow-x-auto rounded-[20px] border border-[color:var(--border)] bg-[color:var(--panel-strong)] p-4 text-xs text-[color:var(--muted)]">
            {checkResult}
          </pre>
        ) : null}
      </SectionCard>
        </>
      ) : (
        outlet
      )}
    </section>
  );
}
