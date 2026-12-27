/** The expressions and aliases are supplied by the owning read query. */
export function invoiceDueDateSql(
  period: string,
  room: string,
  landlord: string,
): string {
  return `(${period} || '-' || lpad((SELECT setting.payment_due_day
    FROM billing_settings setting
    WHERE setting.building_id = ${room}.building_id AND setting.landlord_id = ${landlord}
      AND setting.is_active AND NOT setting.is_deleted
      AND (setting.scope = 'building' OR (setting.scope = 'room' AND setting.room_id = ${room}.id))
    ORDER BY (setting.scope = 'room') DESC
    LIMIT 1)::text, 2, '0'))`;
}
