-- Tahap 2 (P1-5, P1-8): additive local migration.
-- Syncs multi-label Indonesian domain grouping + kompas.id alias with JS,
-- drops unused factcheck-day bucket, aligns web-search-day to 60 credits/day (3/check),
-- and tightens check lease_until to 70s for Vercel Hobby (maxDuration 60s).
begin;

create or replace function private.domain_group(p_domain text)
returns text language plpgsql immutable set search_path='' as $$
declare host text; parts text[]; n integer; last2 text; base text;
begin
  if p_domain is null then return null; end if;
  host:=regexp_replace(lower(btrim(p_domain)),'\.+$','');
  if host='' then return null; end if;
  parts:=string_to_array(host,'.');
  n:=array_length(parts,1);
  if n is null or n<2 then return null; end if;
  last2:=parts[n-1]||'.'||parts[n];
  if n>=3 and last2 in ('co.id','go.id','ac.id','or.id','mil.id','sch.id','desa.id','my.id','web.id','net.id') then
    base:=parts[n-2]||'.'||last2;
  else
    base:=last2;
  end if;
  if base='kompas.id' then return 'kompas.com'; end if;
  return base;
end;
$$;

create or replace function public.reserve_check(p_scope text,p_key text,p_subject text,p_url boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job private.check_jobs; lease uuid; stamp timestamptz:=clock_timestamp(); active integer;
begin
  if p_scope is null or p_scope !~ '^[a-zA-Z0-9_-]{1,64}$'
    or p_key is null or p_key !~ '^[0-9a-f]{64}$'
    or p_subject is null or p_subject !~ '^[0-9a-f]{64}$' or p_url is null then
    raise exception 'Parameter pemeriksaan tidak valid.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('cekfakta-check:'||p_scope,0));
  delete from private.check_counters where ctid in (select ctid from private.check_counters where scope=p_scope and expires_at<stamp limit 100);
  delete from private.check_jobs where ctid in (select ctid from private.check_jobs where scope=p_scope and expires_at<stamp and lease_until<stamp limit 100);
  if not private.spend_check_budget(p_scope,'requests',60,120,1)
    or not private.spend_check_budget(p_scope,'subject:'||p_subject,600,5,1) then
    return jsonb_build_object('status','rate_limited','retryAfter',600);
  end if;
  select * into job from private.check_jobs where scope=p_scope and request_key=p_key for update;
  if found and job.expires_at>stamp then
    if job.state='running' and job.lease_until>stamp then return jsonb_build_object('status','processing','retryAfter',3); end if;
    if job.state='done' and exists(select 1 from public.reports where id=job.report_id and review_status='draft' and updated_at=job.report_version) then
      return jsonb_build_object('status','cached','preview',job.preview);
    end if;
  end if;
  select count(*) into active from private.check_jobs where scope=p_scope and state='running' and lease_until>stamp;
  if active>=3 then return jsonb_build_object('status','busy','retryAfter',5); end if;
  if not private.spend_check_budget(p_scope,'jobs-minute',60,10,1)
    or not private.spend_check_budget(p_scope,'jobs-day',86400,20,1)
    or not private.spend_check_budget(p_scope,'gemini-minute',60,20,2)
    or not private.spend_check_budget(p_scope,'gemini-day',86400,40,2)
    or (p_url and not private.spend_check_budget(p_scope,'url-day',86400,20,1)) then
    return jsonb_build_object('status','budget_exhausted','retryAfter',3600);
  end if;
  lease:=gen_random_uuid();
  insert into private.check_jobs(scope,request_key,token,state,lease_until,expires_at)
    values(p_scope,p_key,lease,'running',stamp+interval '70 seconds',stamp+interval '5 minutes')
    on conflict(scope,request_key) do update set token=excluded.token,state='running',lease_until=excluded.lease_until,
      expires_at=excluded.expires_at,report_id=null,report_version=null,preview=null;
  return jsonb_build_object('status','reserved','token',lease);
end;
$$;

create or replace function public.reserve_web_search(p_scope text,p_key text,p_token uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare job private.check_jobs;
begin
  perform pg_advisory_xact_lock(hashtextextended('cekfakta-check:'||p_scope,0));
  select * into job from private.check_jobs where scope=p_scope and request_key=p_key for update;
  if not found or job.state<>'running' or job.token is distinct from p_token or job.lease_until<clock_timestamp()
    or job.web_search_token is not distinct from p_token then return false; end if;
  -- Worst-case 2 basic Tavily searches + 1 basic extract batch = 3 credits/check (60/day = 20 checks/day).
  if not private.spend_check_budget(p_scope,'web-search-day',86400,60,3) then return false; end if;
  update private.check_jobs set web_search_token=p_token where scope=p_scope and request_key=p_key;
  return true;
end;
$$;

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
    select count(distinct private.domain_group(item->>'source_domain')) into groups
      from jsonb_array_elements(p_document->'candidates') item
      where assessment->'evidenceIds' ? (item->>'candidate_key') and item->>'provider'='tavily'
        and item->>'evidence_kind'='web_source_content' and char_length(item->>'excerpt') between 20 and 1000
        and item->>'content_hash' ~ '^[0-9a-f]{64}$' and item->>'quote_start' is not null and item->>'quote_end' is not null
        and private.domain_group(item->>'source_domain') is not null;
    if p_analysis is distinct from true or groups<2
      or (assessment->>'verdict'='valid' and assessment->>'reasonCode'<>'supported')
      or (assessment->>'verdict'='hoax' and assessment->>'reasonCode'<>'contradicted') then
      raise exception 'Bukti penilaian otomatis belum cukup.' using errcode='22023';
    end if;
  end if;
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

revoke all on function private.domain_group(text) from public,anon,authenticated,service_role;
revoke all on function public.reserve_check(text,text,text,boolean),public.reserve_web_search(text,text,uuid),
  public.complete_check(text,text,uuid,jsonb,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.reserve_check(text,text,text,boolean),public.reserve_web_search(text,text,uuid),
  public.complete_check(text,text,uuid,jsonb,text,text,boolean) to service_role;

commit;
