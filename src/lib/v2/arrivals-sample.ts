/**
 * A list for trying the page. Every hash is a public transaction picked from a block about forty days before
 * this was written. They are nobody's payout that we know of, and some rows were made wrong on purpose:
 * the fee, the bridged token, the network of the seventh row and the row that is listed twice.
 */
export const sampleList=`id,chain,asset,tx_hash,recipient,sent,quoted,quoted_at
SAMPLE-01,xdc,USDC,0xb5519f9fea05607c7334bf0af4c7f3871cd945fbac9c5db47bd958468a2db71b,xdcd48b721a70cf80d54454a515c8b0caf1a12f5927,3.378605,,2026-11-01T21:48:00Z
SAMPLE-02,ethereum,USDC,0xcb6018835018af0f36a6e760bd0245db328b98cf2c8e39d1d16b8a94b9f0dd03,0xdfb52b550230ce6ae3b3216ebb3c460c974a69ff,5500,5510,2026-11-13T04:00:00Z
SAMPLE-03,tron,USDT,cfbb756ce3476ba153958171f144718366d43d7a03a47aa66845e3d38d1038bc,TPay2c6rvhW7xqCFqGhKBMLXKayAQJGQiF,544.5,,2026-11-13T07:15:00Z
SAMPLE-04,polygon,USDC,0xe046712e498ff57e31966e195846a1dc09e55f0677ad9da60e84f0d5c29e2524,0x66ac12d4b93115044c2fb0efb37d3ef992ace14a,37.258551,,
SAMPLE-05,arbitrum,USDC,0x2e123467124fbfb798a46494c7466bb6505374da05988a50b348d36d8c791d9f,0x4dd210ae83a4a6452042cc86ab309ac075af21c5,22.9254,,
SAMPLE-06,arbitrum,USDC,0x2e123467124fbfb798a46494c7466bb6505374da05988a50b348d36d8c791d9f,0x4dd210ae83a4a6452042cc86ab309ac075af21c5,22.9254,,
SAMPLE-07,base,USDT,0xb5a0e5964546cb0967e83b155fb24dafe17141e651ee755259ded4cda727f2b3,0x193f3520fbc1948d46a4cf37f2d1b13ad6c5ea17,55,,
SAMPLE-08,tron,USDT,a72cc06a22556e68cf150ce03c918c6c41f9bae8357aa311e6ef7bb046071945,TQHYHddkEHkQ2r4dQZxb1boSTp7xrkoC3R,380.994,,
SAMPLE-09,avalanche,USDT,0x447aac76925046d1c337bc460a1af28436081faea9a6bacc72a56cc38dbe48eb,0x3062e4ed0282f86d1b8481d06c30d7f2382776a7,1274.44,,2026-11-21T15:28:00Z
SAMPLE-10,bsc,USDT,0x1509f3dc0ed4b7334b88793be28b693a5a52d1aa1c5b224bf52360451b28d01b,,29.48,,
`
