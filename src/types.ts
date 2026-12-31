import {
  DataDescription,
  ModelType,
  DatastoreAdapter,
  Orm,
} from 'functional-models'
import { GetModelPropsFunc, DisposableLayer } from '@node-in-layers/core'

export enum DataNamespace {
  root = '@node-in-layers/data',
}

export enum SupportedDatabase {
  memory = 'memory',
  json = 'json',
  dynamo = 'dynamo',
  redis = 'redis',
  mongo = 'mongo',
  opensearch = 'opensearch',
  mysql = 'mysql',
  postgres = 'postgres',
  sqlite = 'sqlite',
}

export type BasicDatabaseProps = Readonly<{
  environment: string
  systemName: string
  getTableNameForModel?: (
    systemName: string,
    environment: string,
    model: ModelType<any>
  ) => string
  additionalArgs?: readonly any[]
}>

export type KnexConfigProps = Readonly<{
  username?: string
  port?: number
  host?: string
  password?: string
}>

export type SqliteConfigProps = Readonly<{
  filename: string
}>

export type SqlDatabaseObjectsProps = Readonly<{
  datastoreType:
    | SupportedDatabase.mysql
    | SupportedDatabase.postgres
    | SupportedDatabase.sqlite
}> &
  BasicDatabaseProps &
  (KnexConfigProps | SqliteConfigProps)

export type MongoDatabaseObjectsProps = Readonly<{
  host: string
  port?: number
  username?: string
  password?: string
  connectionString?: string
}> &
  BasicDatabaseProps

export type OpensearchDatabaseObjectsProps = Readonly<{
  username: string
  password: string
  host: string
}> &
  BasicDatabaseProps

export type DynamoDatabaseObjectsProps = Readonly<{
  awsRegion: string
  awsClientProps?: Record<string, any>
  httpsAgentConfig?: {
    keepAlive?: boolean
    maxSockets?: number
  }
}> &
  BasicDatabaseProps

export type JsonDatabaseObjectsProps = Readonly<{
  filePath: string
  databaseMode?: boolean
}> &
  BasicDatabaseProps

export type RedisDatabaseObjectsProps = Readonly<{
  host: string
  port?: number
  username?: string
  password?: string
}>

export type DatabaseObjectsProps = Readonly<{
  datastoreType: SupportedDatabase
}> &
  BasicDatabaseProps &
  (
    | DynamoDatabaseObjectsProps
    | OpensearchDatabaseObjectsProps
    | RedisDatabaseObjectsProps
    | MongoDatabaseObjectsProps
    | SqlDatabaseObjectsProps
    | JsonDatabaseObjectsProps
  )

export type SearchResult<T extends DataDescription> = Readonly<{
  instances: readonly T[]
  page?: any
}>

export type NonProvidedDatabaseProps = Omit<
  DatabaseObjectsProps,
  'systemName' | 'environment'
>

export type DefaultDatabaseProps = {
  default: NonProvidedDatabaseProps
}

export type MultiDatabasesProps = DefaultDatabaseProps &
  Record<string, NonProvidedDatabaseProps>

/**
 * Data domain config slice. Compose into a system with ConfigWith<[DataConfig, ...]>.
 */
export type DataConfig = Readonly<{
  [DataNamespace.root]: Readonly<{
    databases: DefaultDatabaseProps | MultiDatabasesProps
  }>
}>

/**
 * Represents a set of database related objects. Both highlevel and low level.
 * These objects can be utilized deep inside a services layer, to access data.
 */
export type DatabaseObjects<T extends object = object> = {
  /**
   * This datastoreAdapter is used for backing the ORM system.
   */
  datastoreAdapter: DatastoreAdapter
  /**
   * @deprecated Managed automatically by the system dispose cycle (`system.dispose()`).
   * Idempotent cleanup function for database connections.
   */
  cleanup: () => Promise<void>
} & T

/**
 * Data services.
 */
export type DataServices = DisposableLayer<
  Readonly<{
    getDatabaseObjects: (props: DatabaseObjectsProps) => DatabaseObjects
    getOrm: (props: { datastoreAdapter: DatastoreAdapter }) => Orm
    /**
     * Gets all databases. This is memoized, so on the first attempt, it will create connections to 1 or more databases
     * and then give you access to those database objects for further use. Very useful in a services layer.
     */
    getDatabases: () => MultiDatabases
    /**
     * @deprecated Use `system.dispose()` instead. Runs idempotent cleanup on every initialized database connection.
     */
    cleanup: () => Promise<void>
    /**
     * A function that gives ModelProps. This is useful for getting enabling ORM based models.
     */
    getModelProps: GetModelPropsFunc
  }>
>

/**
 * The services for the Data package.
 */
export type DataServicesLayer = Readonly<{
  [DataNamespace.root]: DataServices
}>

/**
 * The default database configured.
 */
export type DefaultDatabase = {
  default: DatabaseObjects
}

/**
 * 1 or more databases configured
 */
export type MultiDatabases = DefaultDatabase & Record<string, DatabaseObjects>
