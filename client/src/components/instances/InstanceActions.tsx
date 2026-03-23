import { Link } from "react-router-dom";
import { useI18n } from "../../app/i18n";

type InstanceActionsProps = {
  providerId: string;
  instanceId: string;
  enabled: boolean;
  onStart: () => void;
  onStop: () => void;
  onCheck: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

export function InstanceActions({
  providerId,
  instanceId,
  enabled,
  onStart,
  onStop,
  onCheck,
  onDuplicate,
  onDelete,
}: InstanceActionsProps) {
  const { t } = useI18n();

  return (
    <div className="flex flex-wrap gap-2">
      <Link to={`/providers/${providerId}/${instanceId}`} className="button">
        {t("instance.overview")}
      </Link>
      <Link to={`/providers/${providerId}/${instanceId}/chat`} className="button">
        {t("instance.chat")}
      </Link>
      <Link to={`/providers/${providerId}/${instanceId}/history`} className="button">
        {t("instance.history")}
      </Link>
      <button type="button" onClick={enabled ? onStop : onStart} className="button">
        {enabled ? t("instance.stop") : t("instance.start")}
      </button>
      <button type="button" onClick={onCheck} className="button">
        {t("instance.check")}
      </button>
      <button type="button" onClick={onDuplicate} className="button">
        {t("instance.copy")}
      </button>
      <button type="button" onClick={onDelete} className="button">
        {t("instance.delete")}
      </button>
    </div>
  );
}
