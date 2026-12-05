interface ScoreGaugeProps {
  score: number;
  label: string;
}

export function ScoreGauge({ score, label }: ScoreGaugeProps) {
  const clamped = Math.min(100, Math.max(0, score));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const colorClass =
    clamped >= 80
      ? 'text-rose-500 stroke-rose-500'
      : clamped >= 60
        ? 'text-orange-400 stroke-orange-400'
        : clamped >= 30
          ? 'text-amber-400 stroke-amber-400'
          : 'text-emerald-400 stroke-emerald-400';

  const badgeClass =
    clamped >= 80
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : clamped >= 60
        ? 'bg-orange-500/15 text-orange-300 border-orange-500/30'
        : clamped >= 30
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

  return (
    <div className="flex flex-col items-center justify-center gap-2">
      <div className="relative h-28 w-28">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            className="text-slate-800"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className={`${colorClass} transition-all duration-700 ease-out`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-2xl font-bold tracking-tight ${colorClass.split(' ')[0]}`}>
            {clamped}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-400">/ 100</span>
        </div>
      </div>
      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
        {label} Risk
      </span>
    </div>
  );
}
