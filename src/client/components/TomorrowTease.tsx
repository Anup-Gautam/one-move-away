type TomorrowTeaseProps = {
  resetAt: string;
  timezone: string;
};

export function TomorrowTease({ resetAt, timezone }: TomorrowTeaseProps) {
  const resetLabel = new Date(resetAt).toLocaleString(undefined, {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  return (
    <p className="oma-reset" aria-label="Next daily">
      Next {resetLabel}
    </p>
  );
}
