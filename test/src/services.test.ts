import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { assert } from 'chai'
import sinon from 'sinon'
import {
  CoreNamespace,
  loadSystem,
  LogFormat,
  LogLevelNames,
} from '@node-in-layers/core'
import { create } from '../../src/services.js'
import * as dataDomain from '../../src/index.js'

describe('/src/services.ts', () => {
  describe('#getDatabases()', () => {
    it('should create configured default and named databases', () => {
      const input = {
        context: {
          config: {
            environment: 'test',
            systemName: 'my-system',
            '@node-in-layers/data': {
              databases: {
                default: {
                  datastoreType: 'memory',
                },
                reporting: {
                  datastoreType: 'memory',
                },
              },
            },
          },
        },
      }

      const instance = create(input.context as any)
      const actual = Object.keys(instance.getDatabases())
      const expected = ['default', 'reporting']

      assert.deepEqual(actual, expected)
    })
  })

  describe('#getModelProps()', () => {
    it('should use the default datastore when only crossLayerProps are provided', () => {
      const input = {
        context: {
          config: {
            environment: 'test',
            systemName: 'my-system',
            '@node-in-layers/data': {
              databases: {
                default: {
                  datastoreType: 'memory',
                },
              },
            },
          },
        },
      }

      const instance = create(input.context as any)
      const actual = instance.getModelProps(
        input.context as any,
        {
          logging: {
            ids: [{ requestId: 'request-1' }],
          },
        } as any
      )

      assert.isFunction(actual.Model)
      assert.isFunction(actual.fetcher)
    })

    it('should throw when requesting an unknown datastore name', () => {
      const input = {
        context: {
          config: {
            environment: 'test',
            systemName: 'my-system',
            '@node-in-layers/data': {
              databases: {
                default: {
                  datastoreType: 'memory',
                },
              },
            },
          },
        },
      }

      const instance = create(input.context as any)

      assert.throws(() => {
        instance.getModelProps(input.context as any, 'missing')
      }, 'No database named missing')
    })
  })

  describe('#dispose()', () => {
    it('should be a no-op if getDatabases() was never called', async () => {
      const instance = create({
        config: {
          environment: 'test',
          systemName: 'my-system',
          '@node-in-layers/data': {
            databases: {
              default: {
                // Would throw if lazily initialized during dispose
                datastoreType: 'unhandled-type',
              },
            },
          },
        },
      } as any)

      await instance.dispose!()
    })

    it('should dispose json datastoreAdapter and be idempotent', async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nil-data-json-'))
      try {
        const instance = create({
          config: {
            environment: 'test',
            systemName: 'my-system',
            '@node-in-layers/data': {
              databases: {
                default: {
                  datastoreType: 'json',
                  filePath: path.join(tmpDir, 'db.json'),
                  databaseMode: true,
                },
              },
            },
          },
        } as any)

        const dbs = instance.getDatabases()
        const disposeSpy = sinon.spy(
          dbs.default.datastoreAdapter as any,
          'dispose'
        )

        await instance.cleanup()
        await instance.dispose!()
        await instance.cleanup()

        assert.equal(disposeSpy.callCount, 1)
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true })
      }
    })

    it('should destroy dynamo client on dispose', async () => {
      const instance = create({
        config: {
          environment: 'test',
          systemName: 'my-system',
          '@node-in-layers/data': {
            databases: {
              default: {
                datastoreType: 'dynamo',
                awsRegion: 'us-east-1',
              },
            },
          },
        },
      } as any)

      const dbs = instance.getDatabases() as any
      const destroySpy = sinon.spy(dbs.default.dynamoDbClient, 'destroy')

      await instance.dispose!()

      assert.equal(destroySpy.callCount, 1)
    })

    it('should close opensearch client on dispose', async () => {
      const instance = create({
        config: {
          environment: 'test',
          systemName: 'my-system',
          '@node-in-layers/data': {
            databases: {
              default: {
                datastoreType: 'opensearch',
                host: 'localhost:9200',
                username: 'admin',
                password: 'secret',
              },
            },
          },
        },
      } as any)

      const dbs = instance.getDatabases() as any
      const closeStub = sinon
        .stub(dbs.default.opensearchClient, 'close')
        .resolves()

      await instance.dispose!()

      assert.equal(closeStub.callCount, 1)
    })

    it('should wire dispose into @node-in-layers/core system.dispose()', async () => {
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nil-data-sys-'))
      try {
        const system = await loadSystem({
          environment: 'test',
          config: {
            environment: 'test',
            systemName: 'data-dispose-test',
            [CoreNamespace.root]: {
              logging: {
                logLevel: LogLevelNames.silent,
                logFormat: LogFormat.json,
              },
              layerOrder: ['services'],
              domains: [dataDomain],
            },
            '@node-in-layers/data': {
              databases: {
                default: {
                  datastoreType: 'json',
                  filePath: path.join(tmpDir, 'system-db.json'),
                  databaseMode: true,
                },
              },
            },
          } as any,
        })

        const dataServices = (system.services as any)['@node-in-layers/data']
        assert.isUndefined(dataServices.dispose)
        const dbs = dataServices.getDatabases()
        const disposeSpy = sinon.spy(
          dbs.default.datastoreAdapter as any,
          'dispose'
        )

        await system.dispose()

        assert.equal(disposeSpy.callCount, 1)
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true })
      }
    })
  })
})
