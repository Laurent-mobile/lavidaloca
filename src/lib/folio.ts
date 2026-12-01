// src/lib/folio.ts
// ✅ Nuits écoulées en temps réel (cumul automatique tant que IN_HOUSE)
export const computeNights = (stay: any): number => {
  const start = new Date(stay.check_in_at);
  start.setHours(0, 0, 0, 0);
  const end = stay.check_out_at ? new Date(stay.check_out_at) : new Date();
  end.setHours(0, 0, 0, 0);
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
};

// ✅ Total dû = nuitées (temps réel) + charges (folio_balance)
export const computeTotalDue = (stay: any): number =>
  computeNights(stay) * (Number(stay.nightly_rate) || 0) + (Number(stay.folio_balance) || 0);

