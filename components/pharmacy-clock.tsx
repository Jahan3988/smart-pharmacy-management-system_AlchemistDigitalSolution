"use client";

import { useEffect, useState } from "react";

export function PharmacyClock({ timeZone }: { timeZone: string }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const updateTime = () => setNow(new Date());
    updateTime();
    const intervalId = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  if (!now) {
    return (
      <p aria-live="off" className="mt-2 text-xs text-[#8b9790]">
        Loading local date and time...
      </p>
    );
  }

  const formattedDateTime = new Intl.DateTimeFormat("en-PK", {
    dateStyle: "full",
    timeStyle: "medium",
    timeZone,
  }).format(now);

  return (
    <time
      aria-live="off"
      className="mt-2 block text-xs text-[#8b9790]"
      dateTime={now.toISOString()}
    >
      {formattedDateTime}
    </time>
  );
}
