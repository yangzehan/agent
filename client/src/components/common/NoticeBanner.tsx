type NoticeBannerProps = {
  tone?: "info" | "success" | "warning" | "error";
  message: string;
};

const toneClassName: Record<NonNullable<NoticeBannerProps["tone"]>, string> = {
  info: "border-sky-400/30 bg-sky-500/10 text-sky-100",
  success: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
  warning: "border-amber-400/30 bg-amber-500/10 text-amber-100",
  error: "border-rose-400/30 bg-rose-500/10 text-rose-100",
};

export function NoticeBanner({ tone = "info", message }: NoticeBannerProps) {
  return (
    <div
      role="status"
      className={`rounded-[20px] border px-4 py-3 text-sm leading-6 shadow-[0_18px_50px_rgba(15,23,42,0.18)] ${toneClassName[tone]}`}
    >
      {message}
    </div>
  );
}
