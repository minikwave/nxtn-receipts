-- DuneSQL | Public Arbitrum sample. Validate the hosted result before publication.
-- One Arbitrum V3 pool, WPCI token0, native USDC token1. No attribution.
-- Compare raw totals to Reference.csv for this window only.
WITH events AS (
    SELECT tx_hash, block_time, topic0, data
    FROM arbitrum.logs
    WHERE block_time > TIMESTAMP '2026-11-14 07:07:20'
      AND block_time <= TIMESTAMP '2026-12-14 07:07:20'
      AND contract_address = 0x467f4b89cd73fa2984d299db9a743137dd774eb7
),
per_tx AS (
    SELECT tx_hash,
      count_if(topic0=0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67) AS swaps,
      count_if(topic0=0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c) AS burns,
      count_if(topic0=0x70935338e69775456a85ddef226c395fb668b63fa0115f5f20610b388e6ca9c0) AS collects,
      count_if(topic0=0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde) AS mints,
      sum(CASE WHEN topic0=0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67
        THEN abs(CAST(varbinary_to_int256(varbinary_substring(data,33,32)) AS DECIMAL(38,0))) ELSE 0 END) AS usdc_raw
    FROM events GROUP BY tx_hash
), tagged AS (
    SELECT p.*, t."from" AS tx_sender,
      CASE WHEN p.swaps<>1 THEN 'MULTIPLE_REVIEW'
           WHEN p.burns>0 AND p.collects>0 AND p.mints>0 THEN 'LP_EVENTS'
           WHEN p.burns+p.collects+p.mints=0 THEN 'NO_LP_EVENTS'
           ELSE 'OTHER_REVIEW' END AS context
    FROM per_tx p LEFT JOIN arbitrum.transactions t ON p.tx_hash=t.hash
      AND t.block_time > TIMESTAMP '2026-11-14 07:07:20'
      AND t.block_time <= TIMESTAMP '2026-12-14 07:07:20'
    WHERE p.swaps>0
)
SELECT coalesce(context,'ALL') AS event_group, count(*) AS tx_count, sum(swaps) AS swaps,
  count(DISTINCT tx_sender) AS distinct_senders, count_if(tx_sender IS NULL) AS missing_sender,
  CAST(sum(usdc_raw) AS DOUBLE)/1000000 AS usdc_leg
FROM tagged GROUP BY GROUPING SETS ((context),());
-- Expected LP_EVENTS 45 / 11.940667, NO_LP_EVENTS 3 / 79.371556, ALL 48 / 91.312223.
-- Standalone swap classification is not proof of direct end receipt. Distinct counts are not additive.
