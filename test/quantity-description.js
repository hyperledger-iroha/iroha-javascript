// Run after building the library with node test/quantity-description.js.
const assert = require('assert').strict
const { TxBuilder } = require('../lib/chain')
const commands = require('../lib/proto/commands_pb')

for (const action of ['AddAssetQuantity', 'SubtractAssetQuantity']) {
  const Message = commands[action]
  const method = action[0].toLowerCase() + action.slice(1)
  const quantity = { assetId: 'usd#test', amount: '1' }
  const build = params => {
    const { tx } = new TxBuilder()[method](params)
    const command = tx.getPayload().getReducedPayload().getCommandsList()[0]
    return command['get' + action]()
  }

  const omitted = build(quantity)
  assert.equal(omitted.hasDescription(), false)
  assert.equal(omitted.toObject().description, undefined)
  assert.equal(build(omitted.toObject()).hasDescription(), false)
  const original = omitted.serializeBinary()

  for (const description of ['', 'memo']) {
    const message = build({ description, ...quantity })
    const bytes = message.serializeBinary()
    // Optional string, field 3. An explicit empty string still carries a tag.
    assert.deepEqual([...bytes], [...original, 0x1a, description.length, ...Buffer.from(description)])
    const decoded = Message.deserializeBinary(bytes)
    assert.equal(decoded.hasDescription(), true)
    assert.equal(decoded.getDescription(), description)
    assert.equal(decoded.toObject().description, description)
    decoded.clearDescription()
    assert.equal(decoded.hasDescription(), false)
    assert.deepEqual(decoded.serializeBinary(), original)
  }

  assert.throws(() => build({ ...quantity, description: 42 }))
  assert.throws(() => build({ ...quantity, description: 'a'.repeat(65) }))
  assert.throws(() => build({ ...quantity, unknown: 'memo' }))
  assert.throws(() => build({ assetId: quantity.assetId, description: 'memo' }))
}
