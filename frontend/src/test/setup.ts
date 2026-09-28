import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  document.cookie.split(';').forEach((c) => {
    const name = c.split('=')[0].trim();
    if (name) document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });
});

/* jsdom does not implement scrolling; the app only scrolls as a courtesy. */
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;
