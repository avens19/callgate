// Usage (inside the container, where config env vars are set):
//   npm run contacts
import * as allowedNumbers from '../db/allowedNumbers.repo';
import { formatContactTable } from '../lib/contactTable';

export function printContacts(): void {
  console.log(formatContactTable(allowedNumbers.listAll()));
}

if (require.main === module) {
  printContacts();
}
