import { cn } from "@/lib/utils";

interface ProfileScoreCardProps {
  title: string;
  value: string;
  detail?: string;
  tone?: "neutral" | "positive" | "warning";
}

const toneStyles = {
  neutral: "text-primary-100",
  positive: "text-success-100",
  warning: "text-amber-200",
};

const ProfileScoreCard = ({
  title,
  value,
  detail,
  tone = "neutral",
}: ProfileScoreCardProps) => {
  return (
    <div className="card-border w-full">
      <div className="dark-gradient rounded-2xl p-5 min-h-[136px] flex flex-col justify-between">
        <p className="text-sm font-medium text-light-100">{title}</p>

        <div>
          <p className={cn("text-4xl font-semibold", toneStyles[tone])}>
            {value}
          </p>
          {detail && <p className="mt-2 text-sm">{detail}</p>}
        </div>
      </div>
    </div>
  );
};

export default ProfileScoreCard;
