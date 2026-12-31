import https from 'node:https'
import { state } from '@node-in-layers/core/utils.js'
import {
  ConfigWith,
  CrossLayerProps,
  DisposableLayer,
  ServicesContext,
} from '@node-in-layers/core'
import {
  DatastoreAdapter,
  createOrm,
  ModelInstanceFetcher,
} from 'functional-models'
import { asyncMap } from 'modern-async'
import merge from 'lodash/merge.js'
import get from 'lodash/get.js'
import * as dynamo from '@aws-sdk/client-dynamodb'
import * as jsonDb from 'functional-models-orm-json'
import * as libDynamo from '@aws-sdk/lib-dynamodb'
import { createClient } from 'redis'
import { datastoreAdapter as redisDatastoreAdapter } from 'functional-models-orm-redis'
import { Client as OpenSearchClient } from '@opensearch-project/opensearch'
import { MongoClient } from 'mongodb'
import knex from 'knex'
import curry from 'lodash/curry.js'
import omit from 'lodash/omit.js'
import { datastoreAdapter as dynamoDatastoreAdapter } from 'functional-models-orm-dynamo'
import { datastoreAdapter as opensearchDatastoreAdapter } from 'functional-models-orm-elastic'
import { datastoreAdapter as mongoDatastoreAdapter } from 'functional-models-orm-mongo'
import { datastoreAdapter as sqlDatastoreAdapter } from 'functional-models-orm-sql'
import { datastoreAdapter as memoryDatastoreAdapter } from 'functional-models-orm-memory'
import {
  DatabaseObjectsProps,
  DynamoDatabaseObjectsProps,
  MongoDatabaseObjectsProps,
  OpensearchDatabaseObjectsProps,
  SqlDatabaseObjectsProps,
  SupportedDatabase,
  DatabaseObjects,
  DataConfig,
  DataNamespace,
  NonProvidedDatabaseProps,
  DataServices,
  MultiDatabases,
  MultiDatabasesProps,
  JsonDatabaseObjectsProps,
  RedisDatabaseObjectsProps,
} from './types.js'
import {
  getSystemInfrastructureName,
  defaultGetTableNameForModel,
  getMongoCollectionNameForModel,
} from './libs.js'

const DEFAULT_MONGO_PORT = 27017
const DEFAULT_REDIS_HOST = '127.0.0.1'
const DEFAULT_REDIS_PORT = 6379

type _DatabaseDisposer = () => Promise<void>

const _createIdempotentDispose = (fn: _DatabaseDisposer): _DatabaseDisposer => {
  const disposedState = state<boolean>(false)
  return async () => {
    if (disposedState.get().instance()) {
      return
    }
    disposedState.set(true)
    await fn()
  }
}

const createMongoConnectionString = ({
  host,
  port,
  username,
  password,
  database,
}: {
  host: string
  port?: number | string
  password?: string
  username?: string
  database?: string
}) => {
  return `mongodb://${username ? `${username}:${password}@` : ''}${host}:${
    port || DEFAULT_MONGO_PORT
  }${database ? `/${database}` : ''}`
}

const createRedisDatabaseObjects = ({
  host,
  port,
  username,
  password,
}: RedisDatabaseObjectsProps): DatabaseObjects<{ redisClient: any }> => {
  host = host || DEFAULT_REDIS_HOST
  port = port || DEFAULT_REDIS_PORT
  const redisClient = createClient({
    url: username
      ? `redis://${username}:${password}@${host}:${port}`
      : `redis://${host}:${port}`,
  })
  redisClient.connect()

  return {
    redisClient,
    datastoreAdapter: redisDatastoreAdapter.create({
      redisClient,
    }),
    cleanup: _createIdempotentDispose(async () => {
      await redisClient.destroy()
    }),
  }
}

const createMongoDatabaseObjects = ({
  environment,
  systemName,
  host,
  port,
  username,
  password,
  getTableNameForModel,
  additionalArgs,
  connectionString,
}: MongoDatabaseObjectsProps): DatabaseObjects<{ mongoClient: any }> => {
  const database = getSystemInfrastructureName({
    environment,
    systemName,
  })
  connectionString =
    connectionString ||
    createMongoConnectionString({
      host,
      port,
      username,
      password,
      database,
    })
  // @ts-ignore
  const mongoClient = new MongoClient(
    connectionString,
    ...(additionalArgs ? additionalArgs : [])
  )
  mongoClient.connect()

  const datastoreAdapter = mongoDatastoreAdapter.create({
    mongoClient,
    databaseName: database,
    getCollectionNameForModel: curry(
      getTableNameForModel || getMongoCollectionNameForModel
    )(environment, systemName),
  })
  const cleanup = _createIdempotentDispose(async () => {
    return Promise.resolve()
      .then(async () => {
        await mongoClient.close()
      })
      .catch(error => {
        const errorName = (error as any)?.name
        const errorMessage = (error as any)?.message || String(error)
        const isMongoClientClosedError =
          errorName === 'MongoClientClosedError' &&
          errorMessage.includes(
            'Operation interrupted because client was closed'
          )
        const isCombinedMessageMatch = errorMessage.includes(
          'MongoClientClosedError: Operation interrupted because client was closed'
        )
        if (isMongoClientClosedError || isCombinedMessageMatch) {
          return
        }
        throw error
      })
  })
  return {
    mongoClient,
    datastoreAdapter,
    cleanup,
  }
}

const createJsonDatabaseObjects = (
  props: JsonDatabaseObjectsProps
): DatabaseObjects => {
  const datastoreAdapter = jsonDb.datastoreAdapter.create(props)
  return {
    datastoreAdapter,
    cleanup: _createIdempotentDispose(() => datastoreAdapter.dispose()),
  }
}

const createMemoryDatabaseObjects = (): DatabaseObjects => {
  const datastoreAdapter = memoryDatastoreAdapter.create()
  return {
    datastoreAdapter,
    cleanup: _createIdempotentDispose(() => Promise.resolve()),
  }
}

const createOpensearchDatabaseObjects = ({
  environment,
  systemName,
  username,
  password,
  host,
  getTableNameForModel,
}: OpensearchDatabaseObjectsProps): DatabaseObjects<{
  opensearchClient: any
}> => {
  const node = `https://${username}:${password}@${host}`
  const client = new OpenSearchClient({
    node,
  })
  return {
    opensearchClient: client,
    datastoreAdapter: opensearchDatastoreAdapter.create({
      client,
      getIndexForModel: curry(
        getTableNameForModel || defaultGetTableNameForModel
      )(environment, systemName),
    }),
    cleanup: _createIdempotentDispose(async () => {
      await client.close()
    }),
  }
}

const createSqlDatabaseObjects = (
  props: SqlDatabaseObjectsProps
): DatabaseObjects<{ knexClient: any }> => {
  const needsDatabase = props.datastoreType !== 'sqlite'
  const knexConfig = {
    client: props.datastoreType,
    ...(needsDatabase
      ? {
          database: getSystemInfrastructureName({
            environment: props.environment,
            systemName: props.systemName,
          }),
        }
      : {}),
    connection: {
      ...omit(props, [
        'datastoreType',
        'environment',
        'systemName',
        'database',
      ]),
    },
  }
  // @ts-ignore
  const knexClient = knex(knexConfig)
  const datastoreAdapter = sqlDatastoreAdapter.create({
    knex: knexClient,
    getTableNameForModel: curry(
      props.getTableNameForModel || defaultGetTableNameForModel
    )(props.environment, props.systemName),
    //propertyTypeToParser: sqlParsers.BasicPropertyTypeToParser
  })

  return {
    knexClient,
    datastoreAdapter,
    cleanup: _createIdempotentDispose(async () => {
      await knexClient.destroy()
    }),
  }
}

const createDynamoDatabaseObjects = ({
  awsRegion,
  awsClientProps,
  environment,
  systemName,
  httpsAgentConfig,
  getTableNameForModel,
}: DynamoDatabaseObjectsProps): DatabaseObjects<{
  dynamoLibs: any
  dynamoDbClient: any
}> => {
  const sslAgent = new https.Agent(
    httpsAgentConfig || {
      keepAlive: true,
      maxSockets: 50,
    }
  )

  const awsConfig = {
    region: awsRegion,
    sslAgent,
    ...awsClientProps,
  }

  const dynamoDbClient = new dynamo.DynamoDBClient(awsConfig)
  const aws3 = {
    ...dynamo,
    ...libDynamo,
  }

  const datastoreAdapter = dynamoDatastoreAdapter.create({
    aws3: {
      ...aws3,
      dynamoDbClient,
    },
    getTableNameForModel: curry(
      getTableNameForModel || defaultGetTableNameForModel
    )(environment, systemName),
  })
  return {
    dynamoLibs: aws3,
    dynamoDbClient,
    datastoreAdapter,
    cleanup: _createIdempotentDispose(async () => {
      dynamoDbClient.destroy()
      sslAgent.destroy()
    }),
  }
}

const _supportedToDatastoreAdapterFunc: Record<
  SupportedDatabase,
  (props: any) => DatabaseObjects<any>
> = {
  [SupportedDatabase.memory]: createMemoryDatabaseObjects,
  [SupportedDatabase.dynamo]: createDynamoDatabaseObjects,
  [SupportedDatabase.mongo]: createMongoDatabaseObjects,
  [SupportedDatabase.opensearch]: createOpensearchDatabaseObjects,
  [SupportedDatabase.sqlite]: createSqlDatabaseObjects,
  [SupportedDatabase.mysql]: createSqlDatabaseObjects,
  [SupportedDatabase.postgres]: createSqlDatabaseObjects,
  [SupportedDatabase.json]: createJsonDatabaseObjects,
  [SupportedDatabase.redis]: createRedisDatabaseObjects,
}

export const create = (
  context: ServicesContext<ConfigWith<[DataConfig]>>
): DisposableLayer<DataServices> => {
  const databases = get(context, 'config.@node-in-layers/data.databases') as
    MultiDatabasesProps | undefined
  if (!databases) {
    throw new Error(
      `Must include "${DataNamespace.root}.databases" inside of a config that uses the "${DataNamespace.root}" namespace`
    )
  }

  const databasesState = state<MultiDatabases | undefined>(undefined)
  const disposersState = state<readonly _DatabaseDisposer[]>([])

  const getDatabaseObjects = (props: DatabaseObjectsProps): DatabaseObjects => {
    const func = _supportedToDatastoreAdapterFunc[props.datastoreType]
    if (!func) {
      throw new Error(`Unhandled type ${props.datastoreType}`)
    }
    const databaseObjects = func(props)
    const currentDisposers = disposersState.get().instance() ?? []
    disposersState.set([...currentDisposers, databaseObjects.cleanup])
    return databaseObjects
  }

  const getOrm = (props: { datastoreAdapter: DatastoreAdapter }) => {
    const { Model, fetcher } = createOrm(props)
    return {
      Model,
      fetcher,
    }
  }

  const dispose = async () => {
    const disposers = disposersState.get().instance() ?? []
    databasesState.set(undefined)
    disposersState.set([])
    if (disposers.length === 0) {
      return
    }
    await asyncMap(disposers, (disposeDb: _DatabaseDisposer) => disposeDb(), 1)
  }

  const _getDatabases = (): MultiDatabases => {
    const neededProps = {
      environment: context.config.environment,
      systemName: context.config.systemName,
    }
    const defaultDbProps = merge(
      databases.default,
      neededProps
    ) as DatabaseObjectsProps
    const otherProps: Record<string, NonProvidedDatabaseProps> =
      omit(databases, 'default') || {}
    const otherProps2: Record<string, DatabaseObjectsProps> = Object.entries(
      otherProps
    ).reduce((acc, [x, y]) => {
      return merge(acc, { [x]: merge(y, neededProps) })
    }, {}) as Record<string, DatabaseObjectsProps>

    const defaultDb = getDatabaseObjects(defaultDbProps)
    const otherDatabases: Record<string, DatabaseObjects> = Object.entries(
      otherProps2
    ).reduce(
      (acc, props) => {
        const dbObjects = getDatabaseObjects(props[1])
        return merge(acc, {
          [props[0]]: dbObjects,
        })
      },
      {} as Record<string, DatabaseObjects>
    )
    return {
      default: defaultDb,
      ...otherDatabases,
    }
  }

  const getDatabases = (): MultiDatabases => {
    const existing = databasesState.get().instance()
    if (existing) {
      return existing
    }
    const initialized = _getDatabases()
    databasesState.set(initialized)
    return initialized
  }

  const getModelProps = <
    TModelOverrides extends object = object,
    TModelInstanceOverrides extends object = object,
  >(
    context: ServicesContext,
    datastoreName?: string | CrossLayerProps,
    crossLayerProps?: CrossLayerProps
  ) => {
    const theDatastoreName =
      (crossLayerProps
        ? (datastoreName as string)
        : typeof datastoreName === 'string'
          ? (datastoreName as string)
          : 'default') || 'default'

    const database = getDatabases()[theDatastoreName]
    if (!database) {
      throw new Error(`No database named ${theDatastoreName}`)
    }
    const orm = getOrm(database)
    return {
      Model: orm.Model,
      fetcher: orm.fetcher as ModelInstanceFetcher<
        TModelOverrides,
        TModelInstanceOverrides
      >,
    }
  }

  return {
    getDatabaseObjects,
    getOrm,
    getDatabases,
    cleanup: dispose,
    getModelProps,
    dispose,
  }
}
