import { cn } from "@/lib/utils";

interface CategoryScoreBarsProps {
  categories: ProfileCategoryAverage[];
}

function getScoreBarColor(score: number) {
  if (score >= 80) return "bg-success-100";
  if (score >= 60) return "bg-primary-200";

  return "bg-amber-300";
}

const CategoryScoreBars = ({ categories }: CategoryScoreBarsProps) => {
  if (categories.length === 0) {
    return <p>No category scores yet</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      {categories.map((category) => (
        <div key={category.name}>
          <div className="flex items-center justify-between gap-4">
            <p className="font-semibold text-white">{category.name}</p>
            <p className="shrink-0 text-sm">{category.score}/100</p>
          </div>

          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-dark-200">
            <div
              className={cn(
                "h-full rounded-full",
                getScoreBarColor(category.score)
              )}
              style={{ width: `${category.score}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export default CategoryScoreBars;
