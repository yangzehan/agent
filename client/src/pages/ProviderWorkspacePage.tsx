import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { FieldBlock } from "../components/common/FieldBlock";
import { NoticeBanner } from "../components/common/NoticeBanner";
import { SectionCard } from "../components/common/SectionCard";
import { InstanceList } from "../components/instances/InstanceList";
import { useI18n } from "../app/i18n";
import {
  checkProviderInstance,
  createProviderInstance,
  deleteProviderInstance,
  duplicateProviderInstance,
  getProvider,
  getProviderInstances,
  startProviderInstance,
  stopProviderInstance,
} from "../lib/api";

function translateOrFallback(t: (key: string) => string, key: string, fallback: string) {
  const translated = t(key);
  return translated === key ? fallback : translated;
}

export function ProviderWorkspacePage() {
  const { providerId = "feishu" } = useParams();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "warning" | "error";
    message: string;
  } | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    appId: "",
    appSecret: "",
    bin: "codex",
    workdir: "",
  });

  const providerQuery = useQuery({
    queryKey: ["provider", providerId],
    queryFn: () => getProvider(providerId),
  });
  const instancesQuery = useQuery({
    queryKey: ["provider", providerId, "instances"],
    queryFn: () => getProviderInstances(providerId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createProviderInstance(providerId, {
        name: draft.name,
        config: {
          appId: draft.appId,
          appSecret: draft.appSecret,
          bin: draft.bin,
          workdir: draft.workdir,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
      setShowCreate(false);
      setDraft({ name: "", appId: "", appSecret: "", bin: "codex", workdir: "" });
    },
  });

  const filteredInstances = useMemo(() => {
    const value = search.trim().toLowerCase();
    const instances = instancesQuery.data?.instances ?? [];
    if (!value) {
      return instances;
    }
    return instances.filter(
      ({ instance }) => instance.name.toLowerCase().includes(value) || instance.id.toLowerCase().includes(value),
    );
  }, [instancesQuery.data?.instances, search]);

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instances"] });
    await queryClient.invalidateQueries({ queryKey: ["providers"] });
  }

  function translateTemplate(key: string, replacements: Record<string, string>) {
    return Object.entries(replacements).reduce(
      (value, [token, replacement]) => value.replaceAll(`{${token}}`, replacement),
      t(key),
    );
  }

  function handleActionError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    setFeedback({
      tone: "error",
      message: translateTemplate("instance.feedback.actionFailed", { message }),
    });
  }

  async function handleStart(instanceId: string, instanceName: string) {
    try {
      await startProviderInstance(providerId, instanceId);
      await refresh();
      setFeedback({
        tone: "success",
        message: translateTemplate("instance.feedback.started", { name: instanceName }),
      });
    } catch (error) {
      handleActionError(error);
    }
  }

  async function handleStop(instanceId: string, instanceName: string) {
    try {
      await stopProviderInstance(providerId, instanceId);
      await refresh();
      setFeedback({
        tone: "warning",
        message: translateTemplate("instance.feedback.stopped", { name: instanceName }),
      });
    } catch (error) {
      handleActionError(error);
    }
  }

  async function handleCheck(instanceId: string, instanceName: string) {
    try {
      const result = await checkProviderInstance(providerId, instanceId);
      await refresh();
      setFeedback({
        tone: result.checks.codex.ok && result.checks.feishu.ok ? "success" : "warning",
        message: translateTemplate(
          result.checks.codex.ok && result.checks.feishu.ok
            ? "instance.feedback.checkCompleted"
            : "instance.feedback.checkFailed",
          { name: instanceName },
        ),
      });
    } catch (error) {
      handleActionError(error);
    }
  }

  async function handleDuplicate(instanceId: string, instanceName: string) {
    try {
      await duplicateProviderInstance(providerId, instanceId);
      await refresh();
      setFeedback({
        tone: "success",
        message: translateTemplate("instance.feedback.duplicated", { name: instanceName }),
      });
    } catch (error) {
      handleActionError(error);
    }
  }

  async function handleDelete(instanceId: string, instanceName: string) {
    try {
      await deleteProviderInstance(providerId, instanceId);
      await refresh();
      setFeedback({
        tone: "warning",
        message: translateTemplate("instance.feedback.deleted", { name: instanceName }),
      });
    } catch (error) {
      handleActionError(error);
    }
  }

  return (
    <section className="page-stack">
      <div className="page-hero">
        <p className="eyebrow">{providerId}</p>
        <h2 className="page-title">{providerQuery.data?.provider?.name ?? providerId}</h2>
        <p className="page-copy">
          {translateOrFallback(
            t,
            `provider.${providerId}.description`,
            providerQuery.data?.provider?.description ?? t("providers.title"),
          )}
        </p>
      </div>

      <SectionCard
        title={providerQuery.data?.provider?.name ?? providerId}
        description={translateOrFallback(
          t,
          `provider.${providerId}.description`,
          providerQuery.data?.provider?.description ?? t("providers.title"),
        )}
        actions={
          <div className="flex flex-wrap gap-3">
            <input
              aria-label={t("providers.search")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("providers.search")}
              className="input min-w-[220px]"
            />
            <button type="button" onClick={() => setShowCreate((value) => !value)} className="button button-primary">
              {t("providers.add")}
            </button>
          </div>
        }
      >
        {feedback ? <NoticeBanner tone={feedback.tone} message={feedback.message} /> : null}
        {showCreate ? (
          <div className={`grid gap-4 lg:grid-cols-2 ${feedback ? "mt-5" : ""}`}>
            <FieldBlock label={t("instance.field.instanceName")}>
              <input
                aria-label={t("instance.field.instanceName")}
                value={draft.name}
                onChange={(event) => setDraft((value) => ({ ...value, name: event.target.value }))}
                className="input"
              />
            </FieldBlock>
            <FieldBlock label={t("instance.field.appId")}>
              <input
                aria-label={t("instance.field.appId")}
                value={draft.appId}
                onChange={(event) => setDraft((value) => ({ ...value, appId: event.target.value }))}
                className="input"
              />
            </FieldBlock>
            <FieldBlock label={t("instance.field.appSecret")}>
              <input
                aria-label={t("instance.field.appSecret")}
                value={draft.appSecret}
                onChange={(event) => setDraft((value) => ({ ...value, appSecret: event.target.value }))}
                className="input"
              />
            </FieldBlock>
            <FieldBlock label={t("instance.field.bin")}>
              <input
                aria-label={t("instance.field.bin")}
                value={draft.bin}
                onChange={(event) => setDraft((value) => ({ ...value, bin: event.target.value }))}
                className="input"
              />
            </FieldBlock>
            <FieldBlock label={t("instance.field.workdir")}>
              <input
                aria-label={t("instance.field.workdir")}
                value={draft.workdir}
                onChange={(event) => setDraft((value) => ({ ...value, workdir: event.target.value }))}
                className="input"
              />
            </FieldBlock>
            <div className="flex items-end">
              <button type="button" onClick={() => createMutation.mutate()} className="button button-secondary">
                {createMutation.isPending ? t("providers.creating") : t("providers.create")}
              </button>
            </div>
          </div>
        ) : null}

        <div className="mt-5">
          <InstanceList
            providerId={providerId}
            instances={filteredInstances}
            onStart={(instanceId, instanceName) => void handleStart(instanceId, instanceName)}
            onStop={(instanceId, instanceName) => void handleStop(instanceId, instanceName)}
            onCheck={(instanceId, instanceName) => void handleCheck(instanceId, instanceName)}
            onDuplicate={(instanceId, instanceName) => void handleDuplicate(instanceId, instanceName)}
            onDelete={(instanceId) => {
              if (window.confirm(t("instance.deleteConfirm"))) {
                const instance = filteredInstances.find((entry) => entry.instance.id === instanceId);
                if (instance) {
                  void handleDelete(instanceId, instance.instance.name);
                }
              }
            }}
          />
        </div>
      </SectionCard>
    </section>
  );
}
