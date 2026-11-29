/** What one screen hands to the next within this page session; a reload falls back to the open case. */
export const selection = {
  job: null as string | null,
  /** Open the new job form, with this customer already chosen when not null. */
  newJob: null as { customerId: string | null } | null,
  customer: null as string | null,
  addCustomer: false,
};
