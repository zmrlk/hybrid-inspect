import { useApp } from '../../../app/context.svelte';
import type { Customer } from '../../../domain';
import { loadDirectory, searchCustomers, type CustomerDirectory } from './directory';

/** Search and selection belong to one loaded directory and reset when its session changes. */
class CustomerList {
  query = $state('');
  private selectedId = $state<string | null>(null);

  constructor(
    private readonly directory: CustomerDirectory,
    private readonly today = new Date().toISOString().slice(0, 10),
  ) {}

  get empty() { return this.directory.customers.length === 0; }
  get matches() { return searchCustomers(this.directory, this.query).map((customer) => this.row(customer)); }
  get customer() { return this.directory.customers.find((customer) => customer.id === this.selectedId); }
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
    if (customer.deviceIds.length > 1) tag = { tone: 'attention', text: `${customer.deviceIds.length} devices` };
    else if (first?.warrantyUntil) {
      tag = { tone: first.warrantyUntil < this.today ? 'danger' : 'success', text: first.warrantyUntil.slice(0, 4) };
    }
    return { id: customer.id, name: customer.name, meta, tag };
  }

  select(id: string) { this.selectedId = id; }
  showList() { this.selectedId = null; }
}

/** Each load or retry gets its own selection. A rejected read can be retried by the view. */
export function createCustomerScreen(read = () => loadDirectory(useApp()), today?: string) {
  let attempt = $state(0);
  const listing = $derived.by(() => {
    void attempt;
    return read().then((directory) => new CustomerList(directory, today));
  });
  return {
    get listing() { return listing; },
    retry() { attempt++; },
  };
}
