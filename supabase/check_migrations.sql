-- Pengecek migrasi BARUNA (BUKAN migrasi; tidak mengubah apa pun, hanya membaca).
-- Cara pakai: tempel seluruh isi berkas ini di Supabase SQL Editor DATABASE YANG
-- INGIN DIPERIKSA (main dan intern-update adalah dua database berbeda) lalu Run.
-- Hasil: satu baris per migrasi, kolom "status" berisi OK atau BELUM DIJALANKAN.
-- Jalankan migrasi yang berstatus BELUM DIJALANKAN, berurutan dari atas ke bawah
-- (urutan "no" sama dengan urutan menjalankan), lalu jalankan pengecek ini lagi.
--
-- Catatan: sebagian migrasi tidak diperiksa terpisah karena hanya mengisi data atau
-- digantikan migrasi berikutnya (misalnya 20261014030000 digantikan 20261014040000;
-- 20261003131500, 20260924020000, 20261008020000/040000,
-- 20261009020000 hanya mengubah data). 20261006110000 diperiksa bersama baris
-- 20261015100000. 20261008040000 (mengisi email kontak expert) butuh 20261008030000.
-- Berkas ini perlu ditambah satu baris setiap ada migrasi baru.

WITH checks(no, migration, ok) AS (
  VALUES
  (1, '20260916010000_experts_public_directory',
      to_regclass('public.experts_directory_v') IS NOT NULL),
  (2, '20260917010000_expert_application_storage',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'expert-applications')),
  (3, '20260921010000_trainer_portal_services',
      to_regclass('public.expert_service_requests') IS NOT NULL),
  (4, '20260922010000_trainer_portal_dynamic_data',
      to_regclass('public.expert_trainer_certificates') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_portal_bootstrap')),
  (5, '20260923010000_module_attachments_storage',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'module-attachments')),
  (6, '20260924010000_module_review_approval_workflow',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_can_approve_academy')),
  (7, '20260924030000_official_governance_roles',
      EXISTS (SELECT 1 FROM public.rbac_roles WHERE code = 'approver')),
  (8, '20261003010000_knowledge_resource_submission_storage',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'knowledge-submissions')
      OR EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'knowledge_submission_owner_all')),
  (9, '20261005160000_course_enrollment_applications',
      to_regclass('public.course_enrollment_applications') IS NOT NULL),
  (10, '20261007100000_participant_biodata',
      to_regclass('public.participant_biodata') IS NOT NULL),
  (11, '20261008010000_published_module_revision_branch',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'request_published_module_revision')),
  (12, '20261008030000_publish_expert_contact_email',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                AND table_name = 'experts' AND column_name = 'contact_email')),
  (13, '20261009010000_self_paced_course_enrollments_sync',
      to_regclass('public.self_paced_enrollments') IS NOT NULL),
  (14, '20261013010000_knowledge_resource_metrics_tracking',
      to_regclass('public.knowledge_resource_metrics') IS NOT NULL),
  (15, '20261013010000_platform_partners_catalog',
      to_regclass('public.partners') IS NOT NULL),
  (16, '20261013020000_atomic_knowledge_resource_metrics',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'record_resource_metric')),
  (17, '20261014010000_expert_lifecycle_hardening',
      EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public'
                AND indexname = 'review_subjects_kind_submitter_status_idx')),
  (18, '20261014020000_trainer_status_latest_semantics',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_active_trainer_expert_id'
                AND prosrc LIKE '%ts.version DESC%')),
  (19, '20261014040000_expert_service_assignment',
      to_regclass('public.expert_service_request_events') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_service_request_transition')),
  (20, '20261014050000_trainer_qualification_applications',
      to_regclass('public.expert_trainer_applications') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_application_submit')),
  (21, '20261014060000_fix_admin_lists_email_source',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_service_requests_list'
                AND prosrc LIKE '%auth.users%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_trainer_applications_list'
                AND prosrc LIKE '%auth.users%')),
  (22, '20261015010000_participant_enrollment_integrity',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'course_enrollment_apply')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_course_enrollment_decide')),
  (23, '20261015020000_trainer_module_integrity',
      to_regclass('public.module_quiz_answer_keys') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_module_decide')),
  (24, '20261015030000_trainer_pipeline_hardening',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_module_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_trainer_module_quota')),
  (25, '20261015040000_published_module_revision_roles',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'request_published_module_revision'
                AND prosrc LIKE '%_can_decide_review%')),
  (26, '20261015050000_expert_config_notifications_duplicates',
      to_regclass('public.trainer_level_module_limits') IS NOT NULL
      AND to_regclass('public.notification_reads') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_duplicate_candidates')),
  (27, '20261015060000_expert_decision_atomic',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_decide')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_archive')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_revision_resubmit')),
  (28, '20261015070000_expert_direct_write_lockdown',
      EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'review_drafts_guard_client_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'submit_draft_for_review'
                    AND prosrc LIKE '%_expert_payload_problem%')),
  -- Tetap BELUM setelah dijalankan = masih ada data ganda; lihat NOTICE migrasi itu.
  (29, '20261015080000_expert_uniqueness_guards',
      to_regclass('public.experts_one_active_profile_per_contributor') IS NOT NULL
      AND to_regclass('public.review_drafts_one_fresh_expert_draft_per_user') IS NOT NULL),
  (30, '20261015090000_expert_language_taxonomy',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_language_code')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_sync_languages')),
  (31, '20261015100000_review_subjects_archived_status (juga memeriksa 20261006110000)',
      EXISTS (SELECT 1 FROM pg_constraint
               WHERE conname = 'review_subjects_current_status_check'
                 AND pg_get_constraintdef(oid) LIKE '%archived%')),
  (32, '20261020010000_participant_learning_integrity',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'learning_enrol')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'issue_my_certificate')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'verify_certificate')),
  (33, '20261020030000_expert_profile_ownership',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_is_owner'
                AND prosrc LIKE '%original_contributor_id%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_portal_bootstrap'
                    AND prosrc NOT LIKE '%created_by=v_uid%')),
  -- Nomor urut 33 walau berkasnya 20261020020000: dibuat bersamaan dengan 030000 dan
  -- tidak saling bergantung, jadi boleh dijalankan sebelum atau sesudahnya.
  (34, '20261020020000_module_content_access',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'can_access_module_content'
                AND prosrc LIKE '%original_contributor_id%')),
  (35, '20261020040000_participant_biodata_selfpaced_integrity',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'participant_biodata_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'self_paced_sync')
      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'participant_biodata'
                        AND policyname = 'participant_biodata_own_update')),
  (36, '20261020050000_security_hardening_views_internal_functions',
      (to_regprocedure('public._service_request_log(uuid, uuid, text, text, text, text, text)') IS NULL
       OR NOT has_function_privilege('anon', 'public._service_request_log(uuid, uuid, text, text, text, text, text)', 'EXECUTE'))
      AND (to_regclass('public.languages') IS NULL
           OR NOT has_table_privilege('anon', 'public.languages', 'UPDATE'))),
  (37, '20261020060000_knowledge_resource_decision_atomic',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_kr_decide')),
  (38, '20261020070000_retire_legacy_role_system',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'has_role' AND prosrc LIKE '%has_rbac_role%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'finalize_decision'
                    AND prosrc LIKE '%use_kind_specific_decision%')),
  -- BELUM juga bila migrasi batal karena pengamannya; lihat pesan error di SQL Editor.
  (39, '20261021010000_module_material_metadata_privacy',
      NOT has_column_privilege('anon', 'public.module_registry', 'metadata', 'SELECT')
      AND has_column_privilege('anon', 'public.module_registry', 'title', 'SELECT')
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'kr_module_metadata_guard')),
  (40, '20261021020000_governance_role_alignment',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'has_role' AND prosrc LIKE '%''reviewer''%'
                AND prosrc LIKE '%''approver''%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_assert_reviewer_assignable')),
  -- Jalankan SETELAH no. 39. BELUM juga bila migrasi batal karena pengamannya.
  (41, '20261021030000_retire_legacy_governance_role_codes',
      NOT EXISTS (SELECT 1 FROM public.rbac_roles WHERE code IN ('qa_reviewer', 'management'))),
  (42, '20261021040000_rbac_role_catalog_readable',
      EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rbac_roles'
                AND policyname = 'rbac_roles_catalog_read')),
  (43, '20261021050000_knowledge_resource_submission_rules',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_kr_payload_problem')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'submit_draft_for_review'
                    AND prosrc LIKE '%_kr_payload_problem%')),
  -- BELUM lagi bila tabel baru dibuat sesudahnya dengan izin bawaan; jalankan ulang migrasinya.
  (44, '20261021060000_revoke_anon_write_grants',
      NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
                   WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
                     AND (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE')
                          OR has_table_privilege('anon', c.oid, 'DELETE')))),
  (45, '20261021070000_auth_user_fk_set_null',
      NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_attribute a
                         ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
                   WHERE c.contype = 'f' AND c.confrelid = 'auth.users'::regclass AND c.confdeltype <> 'n'
                     AND (c.conrelid, a.attname) IN (('public.governance_audit_log'::regclass, 'actor_id'),
                                                     ('public.user_roles'::regclass, 'granted_by')))),
  (46, '20261021080000_expert_role_flow_only',
      (SELECT count(*) FROM pg_proc
        WHERE proname IN ('assign_rbac_role', 'revoke_rbac_role', 'request_rbac_role_change', 'decide_rbac_role_change')
          AND prosrc LIKE '%expert_role_managed_by_flow%') = 4),
  (47, '20261021090000_review_direct_write_lockdown',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'review_assignment_declare_conflict')
      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                        AND tablename IN ('review_subjects', 'review_assignments') AND cmd <> 'SELECT')
      AND NOT has_table_privilege('authenticated', 'public.review_subjects', 'UPDATE')
      AND NOT has_table_privilege('authenticated', 'public.review_assignments', 'INSERT')),
  (48, '20261021100000_learning_progress_server_record',
      to_regclass('public.module_quiz_attempts') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'learning_record_quiz_attempt')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_module_learning_summary')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                    AND table_name = 'self_paced_enrollments' AND column_name = 'completion_source')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'self_paced_sync' AND prosrc NOT LIKE '%v_score%')),
  (49, '20261021110000_workflow_status_history_sla',
      to_regclass('public.review_subject_status_history') IS NOT NULL
      AND to_regclass('public.workflow_sla_policies') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'review_subject_status_history_trg')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_workflow_sla_policy')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'training_need_withdraw')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'return_for_revision'
                    AND prosrc LIKE '%already_awaiting_revision%')),
  (50, '20261021120000_trainer_module_update',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_open_module_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_cancel_module_update')),
  (51, '20261022010000_admin_module_revision_live_source',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'request_published_module_revision'
                AND prosrc LIKE '%module_review_in_progress%'
                AND prosrc LIKE '%audit_ref%')),
  (52, '20261022020000_knowledge_resource_live_during_revision',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'contributor_open_resource_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'contributor_cancel_resource_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_kr_decide' AND prosrc LIKE '%nothing_to_decide%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'submit_draft_for_review' AND prosrc LIKE '%update_open%')),
  (53, '20261022030000_expert_profile_update',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_open_profile_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_cancel_profile_update')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_decide' AND prosrc LIKE '%expert_update_open%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_revision_resubmit' AND prosrc LIKE '%update_open%')),
  (54, '20261022040000_content_version_history',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'content_version_history')),
  (55, '20261022050000_trainer_role_from_expert_choice',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_chose_trainer')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_publish_from_subject' AND prosrc LIKE '%_expert_chose_trainer%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_status_backfill_self' AND prosrc LIKE '%_expert_chose_trainer%')),
  (56, '20261023010000_master_data_expertise_trainer_levels',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_data_overview')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_expertise_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_trainer_levels_set')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_payload_problem' AND prosrc LIKE '%expertise_unknown%')
      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                        AND policyname IN ('expertise_taxonomy_admin_write', 'trainer_level_rules_admin_write'))
      AND NOT has_table_privilege('authenticated', 'public.expertise_taxonomy', 'UPDATE')),
  (57, '20261023020000_master_data_trainer_module_limits',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_module_limits_overview')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_module_limits_set' AND prosrc LIKE '%module_limits_stale%')
      AND NOT has_table_privilege('authenticated', 'public.trainer_level_module_limits', 'UPDATE')),
  (58, '20261102010000_master_data_trainer_quota_list',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_trainer_quota_list')),
  (59, '20261102020000_master_data_kh_topics',
      to_regclass('public.kh_topic_taxonomy') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_kh_topic_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_kr_payload_problem' AND prosrc LIKE '%kr_topic_unknown%')),
  (60, '20261102030000_master_data_languages',
      to_regclass('public.languages_taxonomy') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_language_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_kr_payload_problem' AND prosrc LIKE '%kr_language_unknown%')
      AND NOT has_table_privilege('authenticated', 'public.languages_taxonomy', 'UPDATE')),
  (61, '20261102040000_master_data_training_categories',
      to_regclass('public.training_category_taxonomy') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_training_category_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'submit_draft_for_review' AND prosrc LIKE '%_training_need_payload_problem%')),
  (62, '20261104010000_academy_program_admin',
      to_regclass('public.academy_program_drafts') IS NOT NULL
      AND to_regclass('public.master_course_versions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'program_draft_decide')
      AND NOT has_table_privilege('authenticated', 'public.course_offerings', 'UPDATE')),
  (63, '20261104020000_academy_course_cover',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'master_courses' AND column_name = 'cover_path')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_cover_ok')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_apply_course' AND prosrc LIKE '%cover_path%')),
  (64, '20261104030000_academy_program_guards',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_access_rule_unsupported%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.proname IN ('set_offering_classification', 'set_cohort_payment_responsibility',
                        'set_cohort_financial_model', 'set_self_paced_access_model', 'configure_completion_evaluation_requirement',
                        'assign_completion_evaluation_template')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  (65, '20261105010000_certificate_eligibility',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_certificate_eligibility' AND prosrc LIKE '%completion_evaluation_not_configured%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.proname = 'learning_evaluation_submit'
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  (66, '20261105020000_offering_evaluation_template',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_evaluation_template_required%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'program_overview' AND prosrc LIKE '%evaluationTemplates%')),
  (67, '20261105030000_certificate_guards',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'issue_my_certificate' AND prosrc LIKE '%certificate_type_not_available%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_certificate_eligibility' AND prosrc LIKE '%certificate_payment_required%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.proname IN ('set_completion_evaluation_template_status',
                        'add_completion_evaluation_question', 'create_completion_evaluation_template')
                        AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))),
  (68, '20261109010000_completion_approval',
      to_regclass('public.course_completions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'completion_decide')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'issue_my_certificate' AND prosrc LIKE '%certificate_requires_approval%')
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_completion_sync_progress')),
  (69, '20261110010000_offering_application',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'course_enrollment_apply' AND prosrc LIKE '%offering_no_application%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_access_rule_mode_mismatch%')),
  (70, '20261110020000_enrollment_revision_documents',
      to_regclass('public.course_enrollment_documents') IS NOT NULL
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_offerings' AND column_name = 'required_documents')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_course_enrollment_decide' AND prosrc LIKE '%request_revision%')
      AND EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'enrollment-documents' AND NOT public)),
  (71, '20261111010000_enrollment_document_uploads',
      to_regclass('public.course_enrollment_document_uploads') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'enrollment_document_register')
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'course_enrollment_documents_consume_upload')),
  (72, '20261111020000_full_training_documents',
      to_regclass('public.full_training_programs') IS NOT NULL
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_enrollment_document_uploads' AND column_name = 'course_id')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'course_enrollment_apply' AND prosrc LIKE '%full_training_programs%')
      AND EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'enrollment-documents' AND 'image/png' = ANY (allowed_mime_types))),
  (73, '20261111030000_learning_realtime',
      EXISTS (SELECT 1 FROM pg_publication p WHERE p.pubname = 'supabase_realtime' AND (p.puballtables OR (
        EXISTS (SELECT 1 FROM pg_publication_tables t WHERE t.pubname = p.pubname AND t.schemaname = 'public' AND t.tablename = 'course_enrollment_applications')
        AND EXISTS (SELECT 1 FROM pg_publication_tables t WHERE t.pubname = p.pubname AND t.schemaname = 'public' AND t.tablename = 'course_completions'))))),
  (74, '20261116010000_master_data_operator_requests',
      to_regclass('public.master_data_change_requests') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_change_decide')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'master_data_overview' AND prosrc LIKE '%_can_view_master_data%')),
  (75, '20261116020000_publication_hold',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'publication_hold')
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_publication_hold_guard')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'experts' AND column_name = 'publication_held_at')),
  (76, '20261116030000_offering_attendance',
      to_regclass('public.attendance_records') IS NOT NULL
      AND to_regclass('public.offering_sessions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'attendance_record_set')),
  (77, '20261116040000_full_training_replacement',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'full_training_programs' AND column_name = 'replaced_by_offering_code')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'course_enrollment_apply' AND prosrc LIKE '%program_replaced%')),
  -- The auth.sessions trigger (IP/browser) is optional: Supabase may refuse it, and
  -- sign-ins then come from auth.users. See CATATAN_PERBAIKAN 2bg to check which one runs.
  (78, '20261116050000_auth_event_log',
      to_regclass('public.auth_event_log') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_auth_event_write')
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'baruna_auth_log_user')),
  (79, '20261117010000_role_request_guards',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cancel_rbac_role_change')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'request_rbac_role_change' AND prosrc LIKE '%role_not_requestable%')
      AND to_regclass('public.rbac_role_change_requests_one_pending') IS NOT NULL),
  (80, '20261118010000_dynamic_cms',
      to_regclass('public.cms_drafts') IS NOT NULL
      AND to_regclass('public.cms_pages_public_v') IS NOT NULL
      AND to_regclass('public.cms_menu_public_v') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cms_draft_decide')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cms_form_submission_list')),
  (81, '20261119010000_cms_media_gallery_blocks',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_cms_block_problem' AND prosrc LIKE '%cms_block_image_required%')),
  (82, '20261120010000_expert_assignment_review_gate',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_service_request_respond' AND prosrc LIKE '%decline_reason_required%')
      AND EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'expert_service_requests_target_read' AND qual LIKE '%assigned_at%')),
  (83, '20261120020000_cms_form_file_field',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'cms-form-files' AND public = false)
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cms_form_submit' AND prosrc LIKE '%cms_submission_file_invalid%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cms_form_submission_file')),
  (84, '20261120030000_duplicate_check',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'training_need_draft_submit' AND prosrc LIKE '%training_request_duplicate%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'training_request_duplicate_check')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'knowledge_resource_similar')),
  (85, '20261120040000_duplicate_check_links',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_dup_url')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'knowledge_resource_similar' AND prosrc LIKE '%_dup_url%')),
  (86, '20261123010000_admin_full_access',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'assign_rbac_role' AND prosrc LIKE '%high_role_super_admin_only%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'set_user_active' AND prosrc LIKE '%high_role_super_admin_only%')
      AND (SELECT count(*) FROM public.rbac_role_permissions rp JOIN public.rbac_roles r ON r.id = rp.role_id WHERE r.code = 'admin')
          >= (SELECT count(*) FROM public.rbac_role_permissions rp JOIN public.rbac_roles r ON r.id = rp.role_id WHERE r.code = 'super_admin')),
  (87, '20261123020000_completion_attendance_rule',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_offerings' AND column_name = 'completion_min_attendance_pct')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'attendance_summary')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'check_certificate_eligibility' AND prosrc LIKE '%attendance_below_minimum%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_apply_offering' AND prosrc LIKE '%completion_min_attendance_pct%')),
  (88, '20261123030000_expert_availability_periods',
      to_regclass('public.expert_unavailable_periods') IS NOT NULL
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'expert_service_requests' AND column_name = 'activity_starts_on')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_availability_check')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'trainer_unavailable_period_add')),
  (89, '20261123040000_expert_assignment_approval',
      to_regclass('public.expert_assignment_candidates') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'service_request_decide_assignment')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_service_request_transition' AND prosrc LIKE '%direct_assign_disabled%')
      AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expert_service_requests_status_check' AND pg_get_constraintdef(oid) LIKE '%assignment_review%')),
  (90, '20261124010000_expert_candidate_drafts',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'experts' AND column_name = 'claim_code')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_candidate_create')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_unlinked_list')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_profile_can_manage')),
  (91, '20261124020000_expert_profile_claim',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_claim_target')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_expert_set_link_target')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'expert_draft_submit' AND prosrc LIKE '%claim_evidence_required%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_publish_from_subject' AND prosrc LIKE '%link_expert_id%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_expert_claimable' AND prosrc LIKE '%COALESCE%')),
  (92, '20261126010000_training_need_analysis',
      to_regclass('public.training_need_analyses') IS NOT NULL
      AND to_regclass('public.training_need_analysis_requests') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'tna_decide')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'finalize_decision' AND prosrc LIKE '%use_tna_for_approval%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'return_for_revision' AND prosrc LIKE '%tn_operator_pending_only%')
      -- Shared functions replaced by this migration: a later migration that rewrites them
      -- from an older copy would silently drop the TNA rules, so their bodies are checked too.
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'assign_reviewer' AND prosrc LIKE '%_tn_require_assigner%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'reassign_reviewer' AND prosrc LIKE '%_tn_require_assigner%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'cancel_assignment' AND prosrc LIKE '%_tn_require_assigner%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'enforce_review_decision_rules' AND prosrc LIKE '%_is_training_need_subject%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'can_read_review_subject' AND prosrc LIKE '%training_need%')
      AND EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'review_subjects' AND policyname = 'review_subjects_tn_operator_read')),
  (93, '20261126020000_training_need_conversion',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'academy_program_drafts' AND column_name = 'source_tna_id')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_tna_apply_outcome' AND prosrc LIKE '%academy_program_drafts%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'my_training_request_outcome')),
  (94, '20261201010000_review_assignment_close_on_decision',
      EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'review_subject_close_assignments_trg')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_assert_reviewer_assignable' AND prosrc LIKE '%subject_not_open%')
      AND NOT EXISTS (SELECT 1 FROM public.review_assignments a JOIN public.review_subjects s ON s.id = a.subject_id
                       WHERE a.status = 'active' AND s.current_status IN ('approved', 'rejected', 'withdrawn', 'archived'))),
  (95, '20261201020000_review_record_rpc',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'review_record_save')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'review_record_withdraw')
      AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'review_records' AND policyname = 'official_review_record_write')
      AND NOT has_table_privilege('authenticated', 'public.review_records', 'UPDATE')),
  (96, '20261201030000_notification_log',
      to_regclass('public.notification_log') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'notification_log_enqueue')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'notification_log_claim' AND prosrc LIKE '%SKIP LOCKED%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'notification_log_mark' AND prosrc LIKE '%claim_not_current%')
      AND EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'notification_log' AND policyname = 'notification_log_read')
      AND NOT has_table_privilege('authenticated', 'public.notification_log', 'INSERT')),
  (97, '20261202010000_interactive_video',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'module-attachments' AND file_size_limit = 52428800
                AND 'text/vtt' = ANY (allowed_mime_types))
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_assert_module_attachments' AND prosrc LIKE '%52428800%')
      AND to_regclass('public.module_video_progress') IS NOT NULL
      AND to_regclass('public.module_video_checkpoint_state') IS NOT NULL
      AND to_regclass('public.module_video_answer_keys') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_mr_extract_video_keys')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_kr_module_public_metadata' AND prosrc LIKE '%video_checkpoints%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_video_heartbeat' AND prosrc LIKE '%_module_video_next_gate%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_video_answer' AND prosrc LIKE '%stale_question%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_video_quiz_ready')
      AND NOT has_table_privilege('authenticated', 'public.module_video_progress', 'UPDATE')),
  (98, '20261203010000_interactive_video_multi_question',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_module_video_config' AND prosrc LIKE '%questions%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_registry_extract_video_keys' AND prosrc LIKE '%questions%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_module_video_state' AND prosrc LIKE '%questionCount%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_video_answer'
                    AND pg_get_function_identity_arguments(oid) LIKE '%integer[]%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_video_answer'
                        AND pg_get_function_identity_arguments(oid) NOT LIKE '%integer[]%')),
  (99, '20261203020000_module_certificates',
      to_regclass('public.module_completions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_certificate_submit' AND prosrc LIKE '%_module_identity_snapshot%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_module_completion_decide_one' AND prosrc LIKE '%BARUNA-MODUL-%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_completion_overview')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_completion_decide_many')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'verify_certificate' AND prosrc LIKE '%module_completions%')
      AND NOT has_table_privilege('authenticated', 'public.module_completions', 'INSERT')),
  (100, '20261203030000_module_certificate_freeze',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'module_completions' AND column_name = 'module_title')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'module_completions' AND column_name = 'learning_hours')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_module_completion_decide_one' AND prosrc LIKE '%Asia/Jakarta%' AND prosrc LIKE '%learning_hours = v_hours%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_completion_decide_many' AND pg_get_function_identity_arguments(oid) = '_items jsonb')
      AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_completion_decide_many' AND pg_get_function_identity_arguments(oid) <> '_items jsonb')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'verify_certificate' AND prosrc LIKE '%mc.module_title%')),
  (101, '20261207010000_offering_payment_scheme',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_offerings' AND column_name = 'payer_name')
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_offerings' AND column_name = 'participant_share_percent')
      AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_offerings_participant_share_chk')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'offering_payment_profile' AND pg_get_function_identity_arguments(oid) = '_offering_id uuid')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_cost_share_required%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_apply_offering' AND prosrc LIKE '%participant_share_percent = v_share%')),
  (102, '20261207020000_payment_transactions',
      to_regclass('public.payment_transactions') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'payment_transactions_guard')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_bills_issue' AND prosrc LIKE '%offering_payment_profile%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_bill_cancel')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_bills_overview')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_billable_offerings')
      AND NOT has_table_privilege('authenticated', 'public.payment_transactions', 'INSERT')
      AND NOT has_table_privilege('authenticated', 'public.payment_transactions', 'UPDATE')),
  (103, '20261207030000_payment_proof_verification',
      EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'payment-proofs' AND NOT public)
      AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'payment_transactions' AND column_name = 'proof_path')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_proof_submit' AND prosrc LIKE '%storage.objects%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_verify' AND prosrc LIKE '%payment_self_verification_forbidden%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_proof_path')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'learning_progress_mark' AND prosrc LIKE '%_payment_access_open%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_transaction_guard' AND prosrc LIKE '%payment_proof_under_review%')),
  (104, '20261207040000_payment_access_until_paid',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_access_open' AND prosrc LIKE '%billedTo%' AND prosrc LIKE '%verified%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_staff_work')),
  (105, '20261207050000_payment_certificate_reconciliation',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_certificate_ready')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_release_certificates')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_completion_decide_one' AND prosrc LIKE '%_payment_certificate_ready%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_verify' AND prosrc LIKE '%_payment_release_certificates%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_access_model_unsupported%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_transactions_report')),
  (106, '20261207060000_offering_cover',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'course_offerings' AND column_name = 'cover_path')
      AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_offerings_cover_path_format')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_cover_invalid%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_apply_offering' AND prosrc LIKE '%cover_path = v_cover%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_snapshot' AND prosrc LIKE '%cover_path%')
      -- The cover change must not bring back the old block on paid self-paced offerings.
      AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_program_offering_problem' AND prosrc LIKE '%program_access_model_unsupported%')),
  (107, '20261207070000_payment_hardening',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_certificate_unbilled')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_bills_issue' AND prosrc LIKE '%_payment_certificate_unbilled%')
      AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'payment_bills_issue' AND prosrc LIKE '%payment_certificate_billing_later%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_payment_staff_work' AND prosrc LIKE '%awaitingTotal%')
      AND EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'payment_transactions_paid_idx')),
  (108, '20261209010000_module_quiz_sessions',
      EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'module_quiz_sessions')
      AND EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'module_quiz_sessions_one_open')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_open' AND prosrc LIKE '%module_video_quiz_ready%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_save' AND prosrc LIKE '%5 seconds%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_finish' AND prosrc LIKE '%60 seconds%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_reopen')),
  (109, '20261209020000_module_quiz_attempt_limit',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_module_quiz_max_attempts')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_status')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_open' AND prosrc LIKE '%quiz_attempts_exhausted%')),
  (110, '20261209030000_module_quiz_schedule',
      EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'module_quiz_schedules')
      AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'module_quiz_sessions_deadline_ok')
      -- The old rule "no time limit = no deadline" must be gone (a closing time is a deadline).
      AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'module_quiz_sessions_check')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_open' AND prosrc LIKE '%quiz_not_open_yet%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_save' AND prosrc LIKE '%_module_quiz_deadline%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_finish' AND prosrc LIKE '%scheduled%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_status' AND prosrc LIKE '%schedule%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_schedule_set')),
  (111, '20261209040000_module_quiz_extend',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_extend')
      -- The closing time is no longer copied into a new session's deadline.
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'module_quiz_session_open'
                    AND prosrc LIKE '%quiz_not_open_yet%' AND prosrc NOT LIKE '%LEAST(%')),
  (112, '20261210010000_interactive_video_youtube',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = '_assert_module_attachments' AND prosrc LIKE '%youtube:%')),
  (113, '20261211010000_lms_feedback',
      to_regclass('public.lms_feedback') IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.lms_feedback_settings WHERE id)
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'lms_feedback_submit' AND prosrc LIKE '%lms_feedback_limit%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'lms_feedback_list' AND prosrc LIKE '%auth.users%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'lms_feedback_set_popup')),
  (114, '20261211020000_lms_feedback_optional_suggestion',
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'lms_feedback'
                AND column_name = 'suggestion' AND is_nullable = 'YES')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'lms_feedback_submit' AND prosrc LIKE '%Optional since 20261211020000%')),
  (115, '20261215010000_ai_assistant',
      to_regclass('public.ai_assistant_logs') IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.ai_assistant_settings WHERE id)
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ai_assistant_begin' AND prosrc LIKE '%ai_assistant_limit%')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ai_assistant_finish')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ai_assistant_admin_list')
      AND EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'ai_assistant_admin_set')),
  (116, '20261216010000_kr_restore_keeps_revision_state',
      EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'admin_kr_decide' AND prosrc LIKE '%previous_review_status%'
                AND prosrc LIKE '%v_back_to_revision%'))
)
SELECT no, migration,
       CASE WHEN ok THEN 'OK' ELSE 'BELUM DIJALANKAN' END AS status
  FROM checks
 ORDER BY no;
