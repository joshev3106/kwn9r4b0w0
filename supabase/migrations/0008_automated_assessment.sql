-- AI-02: provisional check verdict is separate from the admin's editorial verdict.
-- Apply locally without reset; cloud requires separate release approval.
begin;
alter table public.report_private add column automated_assessment jsonb;
alter table public.report_private add constraint automated_assessment_shape check (
  automated_assessment is null or (
    jsonb_typeof(automated_assessment)='object'
    and automated_assessment->>'policyVersion' is not null
    and automated_assessment->>'policyVersion'='evidence-v1'
    and automated_assessment->>'verdict' is not null
    and automated_assessment->>'verdict' in ('valid','hoax','unverified')
    and automated_assessment->>'reason' is not null
    and char_length(automated_assessment->>'reason') between 1 and 1000
    and automated_assessment->'evidenceIds' is not null
    and jsonb_typeof(automated_assessment->'evidenceIds')='array'
  )
);

create or replace function public.complete_check(p_scope text,p_key text,p_token uuid,p_document jsonb,p_input_type text,p_url text,p_analysis boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare response jsonb; refs jsonb; assessment jsonb; groups integer;
begin
  assessment:=coalesce(p_document->'assessment',jsonb_build_object('verdict','unverified',
    'reason','Isi sumber belum cukup untuk penilaian otomatis.','reasonCode','no_full_text','evidenceIds','[]'::jsonb,'policyVersion','evidence-v1'));
  if jsonb_typeof(assessment) is distinct from 'object'
    or assessment->>'policyVersion' is distinct from 'evidence-v1'
    or assessment->>'verdict' is null or assessment->>'verdict' not in ('valid','hoax','unverified')
    or jsonb_typeof(assessment->'reason') is distinct from 'string'
    or coalesce(char_length(assessment->>'reason'),0) not between 1 and 1000
    or assessment->>'reasonCode' is null or assessment->>'reasonCode' not in ('no_full_text','partial_context','conflicting_evidence','insufficient_sources','supported','contradicted')
    or jsonb_typeof(assessment->'evidenceIds') is distinct from 'array' then
    raise exception 'Penilaian otomatis tidak valid.' using errcode='22023';
  end if;
  if (select count(*) from jsonb_object_keys(assessment))<>5 or jsonb_array_length(assessment->'evidenceIds')>10
    or jsonb_typeof(p_document->'candidates') is distinct from 'array' then
    raise exception 'Kontrak penilaian tidak valid.' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_array_elements(assessment->'evidenceIds') id
    where jsonb_typeof(id)<>'string' or not exists(select 1 from jsonb_array_elements(p_document->'candidates') item
      where item->>'candidate_key'=id#>>'{}' and item->>'evidence_kind'='web_source_content' and item->>'excerpt' is not null)) then
    raise exception 'Kutipan penilaian tidak tersedia.' using errcode='22023';
  end if;
  if assessment->>'verdict'<>'unverified' then
    select count(distinct substring(lower(item->>'source_domain') from '([^.]+\.[^.]+)$')) into groups
      from jsonb_array_elements(p_document->'candidates') item
      where assessment->'evidenceIds' ? (item->>'candidate_key') and item->>'provider'='tavily'
        and item->>'evidence_kind'='web_source_content' and char_length(item->>'excerpt') between 20 and 1000
        and item->>'content_hash' ~ '^[0-9a-f]{64}$' and item->>'quote_start' is not null and item->>'quote_end' is not null;
    if p_analysis is distinct from true or groups<2
      or (assessment->>'verdict'='valid' and assessment->>'reasonCode'<>'supported')
      or (assessment->>'verdict'='hoax' and assessment->>'reasonCode'<>'contradicted') then
      raise exception 'Bukti penilaian otomatis belum cukup.' using errcode='22023';
    end if;
  end if;
  -- Existing lease, draft-only insertion, RLS, provenance and audit remain atomic.
  response:=private.complete_check_v1(p_scope,p_key,p_token,p_document,p_input_type,p_url,p_analysis);
  update public.report_private set automated_assessment=assessment where report_id=(response->>'id')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object('url',item->>'source_url','title',item->>'source_title',
    'publisher',item->>'publisher','publishedAt',item->>'source_published_at','reviewedAt',item->>'review_date',
    'excerpt',item->>'excerpt','kind',item->>'evidence_kind')),'[]'::jsonb)
    into refs from jsonb_array_elements(p_document->'candidates') item;
  response:=response||jsonb_build_object('verdict',assessment->>'verdict','assessmentType','automated','sources',refs,
    'notice','Penilaian otomatis berdasarkan bukti, belum ditinjau admin. Laporan masuk daftar publik hanya setelah persetujuan admin.');
  update private.check_jobs set preview=response where scope=p_scope and request_key=p_key and token=p_token;
  return response;
end;
$$;
revoke all on function public.complete_check(text,text,uuid,jsonb,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.complete_check(text,text,uuid,jsonb,text,text,boolean) to service_role;
commit;
