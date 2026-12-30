import App from './App.vue'
import { createApp } from 'vue'
import { Bytes, Hash, KeyPair, PublicKey, Signature } from '@iroha/core/crypto'

// Exercise the browser bundle in the application window without starting peer polling.
if (new URLSearchParams(location.search).has('crypto')) {
  Object.assign(window, { irohaCrypto: { Bytes, Hash, KeyPair, PublicKey, Signature } })
} else {
  createApp(App).mount('#app')
}
