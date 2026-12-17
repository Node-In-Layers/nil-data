import { assert } from 'chai'
import { describe, it } from 'mocha'
import { schema } from '../../src/config.js'
import { DataNamespace, SupportedDatabase } from '../../src/types.js'

describe('/src/config.ts', () => {
  describe('#schema', () => {
    it('should accept a valid data config slice', () => {
      const input = {
        systemName: 'my-system',
        environment: 'test',
        [DataNamespace.root]: {
          databases: {
            default: {
              datastoreType: SupportedDatabase.memory,
            },
            reporting: {
              datastoreType: SupportedDatabase.mongo,
              host: 'localhost',
            },
          },
        },
      }
      const actual = schema.safeParse(input)
      assert.isTrue(actual.success)
    })
    it('should reject when default datastoreType is missing', () => {
      const input = {
        systemName: 'my-system',
        environment: 'test',
        [DataNamespace.root]: {
          databases: {
            default: {},
          },
        },
      }
      const actual = schema.safeParse(input)
      assert.isFalse(actual.success)
    })
    it('should reject an unknown datastoreType', () => {
      const input = {
        systemName: 'my-system',
        environment: 'test',
        [DataNamespace.root]: {
          databases: {
            default: {
              datastoreType: 'not-a-db',
            },
          },
        },
      }
      const actual = schema.safeParse(input)
      assert.isFalse(actual.success)
    })
  })
})
