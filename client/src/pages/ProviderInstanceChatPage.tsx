import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { WebChatPanel } from "../components/chat/WebChatPanel";
import { SectionCard } from "../components/common/SectionCard";
import { useI18n } from "../app/i18n";
import { getInstanceChat, resetInstanceChat, sendInstanceChat } from "../lib/api";

export function ProviderInstanceChatPage() {
  const { providerId = "feishu", instanceId = "" } = useParams();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");

  const chatQuery = useQuery({
    queryKey: ["provider", providerId, "instance", instanceId, "chat"],
    queryFn: () => getInstanceChat(providerId, instanceId),
    enabled: Boolean(instanceId),
  });

  const sendMutation = useMutation({
    mutationFn: () => sendInstanceChat(providerId, instanceId, prompt),
    onSuccess: async () => {
      setPrompt("");
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId, "chat"] });
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId, "bindings"] });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => resetInstanceChat(providerId, instanceId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["provider", providerId, "instance", instanceId, "chat"] });
    },
  });

  return (
    <SectionCard title={t("instance.chat")} description={t("instance.chat.empty")}>
      <WebChatPanel
        prompt={prompt}
        onPromptChange={setPrompt}
        onSend={() => sendMutation.mutate()}
        onReset={() => resetMutation.mutate()}
        isSending={sendMutation.isPending || resetMutation.isPending}
        messages={chatQuery.data?.messages ?? []}
      />
    </SectionCard>
  );
}
