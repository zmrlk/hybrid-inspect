import type { CollectionName, DocOf, Repository } from '../../../data/repository';

/** A change of record clears the old value while the first snapshot arrives. */
export function watchRecord<C extends CollectionName>(repository: () => Repository, collection: C, key: () => string | null) {
  let data = $state.raw<DocOf<C> | null>(null);
  let loading = $state(false);
  $effect(() => {
    data = null;
    const id = key();
    loading = !!id;
    if (id) return repository().subscribeDoc(collection, id, value => {
      data = value;
      loading = false;
    });
  });
  return { get current() { return data; }, get loading() { return loading; } };
}
