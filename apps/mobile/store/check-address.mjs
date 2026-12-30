import process from 'node:process';
import { setupAddress } from '../src/address.ts';

if (!setupAddress(process.env.LMS_URL)) {
  process.stderr.write('Use your LMS home for LMS_URL, such as https://learn.example.org/team.\n');
  process.exitCode = 1;
}
