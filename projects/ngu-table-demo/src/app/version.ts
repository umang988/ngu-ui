import dropdown from '../../../ngu-dropdown/package.json';
import pkg from '../../../ngu-table/package.json';

/** The library's version, read from its package.json so the site never shows a stale one. */
export const VERSION: string = pkg.version;

/** ngu-dropdown's version: a peer of the table, and imported by the filter demo on StackBlitz. */
export const DROPDOWN_VERSION: string = dropdown.version;
