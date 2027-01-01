SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "scorm_packages" DROP CONSTRAINT "scorm_packages_scorm_version_known";--> statement-breakpoint
ALTER TABLE "scorm_packages" ADD CONSTRAINT "scorm_packages_scorm_version_known" CHECK ("scorm_packages"."scorm_version" in ('1.2', '2004', 'ims', 'h5p', 'h5p_silent'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
