ALTER TABLE quality_experiment ADD COLUMN corrected_profile TEXT;
--> statement-breakpoint
UPDATE quality_experiment SET corrected_profile='tee'
WHERE id IN (
  '07d5caf98c505b8dac723b73adb2c6a5d7bbae24d13e2c449c781854e00ace34',
  '8394421a5d6e162333fef9b580267d0df5bf40891fe9785cd0b975060d5d61e9'
) AND profile='tank' AND model='gpt-image-1.5';
