type BrowserCrypto = Pick<typeof import('@iroha/core/crypto'), 'Bytes' | 'Hash' | 'KeyPair' | 'PublicKey' | 'Signature'>

it('hashes hex and byte input against the SDK test vector', () => {
  cy.visit('/?crypto')
  cy.window().its('irohaCrypto').then(({ Bytes, Hash }: BrowserCrypto) => {
    const expected = '28517e4cdf6c90798c1a983b03727ca7743c21a3880672429ccfc5bd15ea5f73'
    const message = Bytes.hex('01020304')
    expect(Hash.hash(message).payload.hex()).to.equal(expected)
    expect(Hash.hash(Bytes.array(message.array())).payload.hex()).to.equal(expected)
  })
})

it('round-trips a browser signature and rejects a changed message', () => {
  cy.visit('/?crypto')
  cy.window().its('irohaCrypto').then(({ Bytes, KeyPair, PublicKey, Signature }: BrowserCrypto) => {
    const pair = KeyPair.random()
    const message = Bytes.hex('deadbeef')
    const signed = pair.privateKey().sign(Bytes.array(message.array()))
    const publicKey = PublicKey.fromMultihash(pair.publicKey().multihash())
    const signature = Signature.fromRaw(Bytes.hex(signed.payload.hex()))
    expect(() => signature.verify(publicKey, message)).not.to.throw()
    expect(() => signature.verify(publicKey, Bytes.hex('feedbabe'))).to.throw()
  })
})
