-- Store North American numbers without the leading 1 (see lib/phoneNumber.ts).
-- OR IGNORE: if both forms of a number were entered, the 10-digit row wins
-- and the 1-prefixed duplicate is removed below.
UPDATE OR IGNORE allowed_numbers
  SET number = substr(number, 2)
  WHERE length(number) = 11 AND substr(number, 1, 1) = '1';
DELETE FROM allowed_numbers
  WHERE length(number) = 11 AND substr(number, 1, 1) = '1';
