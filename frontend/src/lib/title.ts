import { useEffect } from 'react';
import { useT } from '../i18n';

/* Every tab and search result names the product: "Plans | PastPitch". A page
   with no name of its own (home, simulator) says what the product is. */
export function useDocumentTitle(page?: string): void {
  const t = useT();
  const title = page ? page + ' | ' + t.common.brand : t.common.brand + ' | ' + t.common.brandSub;
  useEffect(() => { document.title = title; }, [title]);
}
