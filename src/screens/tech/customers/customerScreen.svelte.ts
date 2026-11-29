import { useApp } from '../../../app/context.svelte';
import type { Customer } from '../../../domain';
import { jobsOf, unpaidJobs } from '../job/jobs';
import { loadDirectory, searchCustomers, type CustomerDirectory } from './directory';
import { s } from './strings';

/** Search and selection belong to one loaded directory and reset when its session changes. */
class CustomerList {
  query = $state('');
  private selectedId = $state<string | null>(null);

  constructor(
    private readonly directory: CustomerDirectory,
    private readonly today = new Date().toISOString().slice(0, 10),
    selected: string | null = null,
  ) {
    this.selectedId = selected;
  }

  get empty() { return this.directory.customers.length === 0; }
  get matches() { return searchCustomers(this.directory, this.query).map((customer) => this.row(customer)); }
  get customer() { return this.directory.customers.find((customer) => customer.id === this.selectedId); }
  get jobs() { return jobsOf(this.directory).filter((job) => job.customerId === this.selectedId).reverse(); }
  get devices() {
    return (this.customer?.deviceIds ?? []).map((id) => ({
      id, details: this.directory.devices.find((device) => device.id === id),
    }));
  }

  /** One list line: contact, first device and a tag for warranty year or device count. */
  private row(customer: Customer) {
    const devices = customer.deviceIds.flatMap((id) => this.directory.devices.find((d) => d.id === id) ?? []);
    const first = devices[0];
    const meta = [customer.address, customer.notes, customer.phone, first && `${first.model} (${first.serialNumber})`]
      .filter(Boolean).join(' · ');
    let tag: { tone: 'success' | 'attention' | 'danger'; text: string } | null = null;
    const unpaid = unpaidJobs(this.directory).filter((job) => job.customerId === customer.id).length;
    if (unpaid) tag = { tone: 'danger', text: s.unpaidTag(unpaid) };
    else if (customer.deviceIds.length > 1) tag = { tone: 'attention', text: s.deviceCount(customer.deviceIds.length) };
    else if (first?.warrantyUntil) {
      tag = { tone: first.warrantyUntil < this.today ? 'danger' : 'success', text: first.warrantyUntil.slice(0, 4) };
    }
    return { id: customer.id, name: customer.name, meta, tag };
  }

  select(id: string) { this.selectedId = id; }
  showList() { this.selectedId = null; }
}

/** Each load or retry gets its own selection. A rejected read can be retried by the view. */
export function createCustomerScreen(read = () => loadDirectory(useApp()), today?: string, selected: string | null = null) {
  let attempt = $state(0);
  let pick = selected;
  const listing = $derived.by(() => {
    void attempt;
    const open = pick;
    pick = null;
    return read().then((directory) => new CustomerList(directory, today, open));
  });
  return {
    get listing() { return listing; },
    /** Reloads the directory, optionally opening one customer. */
    retry(select: string | null = null) { pick = select; attempt++; },
  };
}
