import { useApp } from '../../../app/context.svelte';
import { loadDirectory, searchCustomers, type CustomerDirectory } from './directory';

/** Search and selection belong to one loaded directory and reset when its session changes. */
class CustomerList {
  query = $state('');
  private selectedId = $state<string | null>(null);

  constructor(private readonly directory: CustomerDirectory) {}

  get empty() { return this.directory.customers.length === 0; }
  get matches() { return searchCustomers(this.directory, this.query); }
  get customer() { return this.directory.customers.find((customer) => customer.id === this.selectedId); }
  get devices() {
    return (this.customer?.deviceIds ?? []).map((id) => ({
      id, details: this.directory.devices.find((device) => device.id === id),
    }));
  }

  select(id: string) { this.selectedId = id; }
  showList() { this.selectedId = null; }
}

/** Each load or retry gets its own selection. A rejected read can be retried by the view. */
export function createCustomerScreen(read = () => loadDirectory(useApp())) {
  let attempt = $state(0);
  const listing = $derived.by(() => {
    void attempt;
    return read().then((directory) => new CustomerList(directory));
  });
  return {
    get listing() { return listing; },
    retry() { attempt++; },
  };
}
