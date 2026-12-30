import { expect, test } from 'vitest'

import type { JsonValue } from 'type-fest'
import { Client, QueryValidationError, TransactionRejectedError } from '@iroha/client'
import { getCodec } from '@iroha/core'
import { Bytes } from '@iroha/core/crypto'
import * as dm from '@iroha/core/data-model'
import { CHAIN } from '@iroha/test-configuration'
import { useNetwork } from './util.ts'

const DOMAIN = new dm.Name('company')
const COIN = new dm.AssetDefinitionId(new dm.Name('coin'), DOMAIN)

function randomAccount() {
  const keypair = dm.KeyPair.random()
  return { keypair, id: new dm.AccountId(keypair.publicKey(), DOMAIN) }
}

/** The default executor reads multisignature instructions from the JSON payload of a custom instruction. */
function multisig(payload: JsonValue) {
  return dm.InstructionBox.Custom({ payload: dm.Json.fromValue(payload) })
}

/** A peer rejects a query that selects a metadata key which does not exist. */
function isMissingKey(error: unknown, key: string) {
  if (!(error instanceof QueryValidationError) || error.reason.kind !== 'QueryFailed') return false
  const { reason: { value: fail } } = error
  return fail.kind === 'Find' && fail.value.kind === 'MetadataKey' && fail.value.value.value === key
}

test('a shared account pays once two of its three signatories approve', async () => {
  const { peers: [peer] } = await useNetwork({ peers: 1 })
  const [bob, carol, dave, supplier, treasury] = Array.from({ length: 5 }, randomAccount)

  const actAs = ({ id, keypair }: ReturnType<typeof randomAccount>) =>
    new Client({
      toriiBaseURL: new URL(`http://localhost:${peer.ports.api}`),
      authority: id,
      authorityPrivateKey: keypair.privateKey(),
      chain: CHAIN,
    })
  const submit = (client: Client, ...instructions: dm.InstructionBox[]) =>
    client.transaction(dm.Executable.Instructions(instructions)).submit({ verify: true })

  const balances = async () => {
    const assets = await peer.client.find.assets()
      .filterWith((asset) => dm.CompoundPredicate.Atom(asset.id.definition.equals(COIN)))
      .executeAll()
    const of = (account: dm.AccountId) =>
      assets.find((asset) => asset.id.account.toJSON() === account.toJSON())?.value.mantissa ?? 0n
    return { treasury: of(treasury.id), supplier: of(supplier.id) }
  }
  const treasuryMetadata = async (key: string) => {
    const values = await peer.client.find.accounts()
      .filterWith((account) => dm.CompoundPredicate.Atom(account.id.equals(treasury.id)))
      .selectWith((account) => account.metadata.key(new dm.Name(key)))
      .executeAll()
      .catch((error) => {
        if (isMissingKey(error, key)) return []
        throw error
      })
    return values.map((value) => value.asValue())
  }

  // The domain owner registers the personal accounts first and the shared account after them.
  await submit(
    peer.client,
    dm.InstructionBox.Register.Domain({ id: DOMAIN, logo: null, metadata: [] }),
    ...[bob, carol, dave, supplier].map(({ id }) => dm.InstructionBox.Register.Account({ id, metadata: [] })),
    dm.InstructionBox.Register.AssetDefinition({
      id: COIN,
      spec: { scale: 0 },
      mintable: dm.Mintable.Infinitely,
      logo: null,
      metadata: [],
    }),
  )
  await submit(
    peer.client,
    multisig({
      Register: {
        account: treasury.id.toJSON(),
        spec: {
          signatories: Object.fromEntries([bob, carol, dave].map(({ id }) => [id.toJSON(), 1])),
          quorum: 2,
          transaction_ttl_ms: 60 * 60 * 1000,
        },
      },
    }),
  )
  await submit(
    peer.client,
    dm.InstructionBox.Mint.Asset({
      object: dm.Decimal.parse('100'),
      destination: new dm.AssetId(treasury.id, COIN),
    }),
  )
  expect(await treasuryMetadata('multisig/spec')).toEqual([expect.objectContaining({ quorum: 2 })])

  // A proposal carries instructions as JSON. An approval refers to the hash of their binary form.
  const payment = {
    source: new dm.AssetId(treasury.id, COIN),
    object: dm.Decimal.parse('40'),
    destination: supplier.id,
  }
  const instructionsHash = dm.Hash.hash(
    Bytes.array(dm.Vec.with(getCodec(dm.InstructionBox)).encode([dm.InstructionBox.Transfer.Asset(payment)])),
  ).payload.hex()
  const proposalKey = `multisig/proposals/${instructionsHash}`
  const propose = multisig({
    Propose: {
      account: treasury.id.toJSON(),
      instructions: [{
        Transfer: {
          Asset: {
            source: payment.source.toJSON(),
            object: payment.object.toJSON(),
            destination: payment.destination.toJSON(),
          },
        },
      }],
      transaction_ttl_ms: null,
    },
  })
  const approve = multisig({ Approve: { account: treasury.id.toJSON(), instructions_hash: instructionsHash } })

  await expect(submit(actAs(supplier), propose)).rejects.toBeInstanceOf(TransactionRejectedError)
  expect(await treasuryMetadata(proposalKey)).toEqual([])

  // Proposing counts as the first approval, which is not enough for the quorum.
  await submit(actAs(bob), propose)
  expect(await treasuryMetadata(proposalKey)).toEqual([expect.objectContaining({ approvals: [bob.id.toJSON()] })])
  expect(await balances()).toEqual({ treasury: 100n, supplier: 0n })

  await expect(submit(actAs(supplier), approve)).rejects.toBeInstanceOf(TransactionRejectedError)
  await submit(actAs(bob), approve)
  expect(await balances()).toEqual({ treasury: 100n, supplier: 0n })

  // The second signatory completes the quorum. The payment runs and the proposal is removed.
  await submit(actAs(carol), approve)
  expect(await balances()).toEqual({ treasury: 60n, supplier: 40n })
  expect(await treasuryMetadata(proposalKey)).toEqual([])

  await expect(submit(actAs(dave), approve)).rejects.toBeInstanceOf(TransactionRejectedError)
  expect(await balances()).toEqual({ treasury: 60n, supplier: 40n })
})
