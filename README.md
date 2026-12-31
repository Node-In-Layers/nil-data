# Data - A Node In Layers Package used for handling data and databases.

![Unit Tests](https://github.com/Node-In-Layers/nil-data/actions/workflows/ut.yml/badge.svg?branch=main)
[![Coverage Status](https://coveralls.io/repos/github/Node-In-Layers/nil-data/badge.svg?branch=main)](https://coveralls.io/github/Node-In-Layers/nil-data?branch=main)

This repository focuses on accessing and manipulating data, especially the ability to easily communicate with different databases. This package provides the "getModelProps" interface, for `@node-in-layers/core` so that Models can be backed with an ORM.

# How To Install

`npm i @node-in-layers/data@latest`

## Supported Databases

- Mongo - [functional-models-orm-mongo](https://github.com/monolithst/functional-models-orm-mongo)
- MySql - [functional-models-orm-sql](https://github.com/monolithst/functional-models-orm-sql)
- ElasticSearch / OpenSearch - [functional-models-orm-elastic](https://github.com/monolithst/functional-models-orm-elastic)
- Postgresql - [functional-models-orm-sql](https://github.com/monolithst/functional-models-orm-sql)
- Sqlite - [functional-models-orm-sql](https://github.com/monolithst/functional-models-orm-sql)
- AWS Dynamo DB - [functional-models-orm-dynamo](https://github.com/monolithst/functional-models-orm-dynamo)
- In-Memory - [functional-models-orm-memory](https://github.com/monolithst/functional-models-orm-memory)
- JSON - [functional-models-orm-json](https://github.com/monolithst/functional-models-orm-json)
- Redis - [functional-models-orm-redis](https://github.com/monolithst/functional-models-orm-redis)

## How To Add To a Node In Layers System

To use this package you must do the following:

1. Add this package to the `domains` property.
1. Add `modelFactory: "@node-in-layers/data"` to the core configuration.
1. Add a `@node-in-layers/data` section to your configuration file.
1. Optional/Recommended: Add `modelCruds:true` to the core configuration.

We recommend that you put the `data` domain as one of the earliest domains; it does not have any requirements, and subsequent packages likely want to use it.

`DataConfig` is a domain config slice. Compose it in your app types with `ConfigWith<[DataConfig, ...]>` and type layers the same way. The package exports `config.schema`, which `loadSystem` validates after globals.

Import domains statically. Do not use `Promise.all` / dynamic `import()` to build the `domains` list.

```typescript
// src/types.ts
import { ConfigWith } from '@node-in-layers/core'
import { DataConfig } from '@node-in-layers/data'

export type SystemConfig = ConfigWith<[DataConfig]>
```

#### Example inside a `config.base.mts` file:

```typescript
import { CoreNamespace, LogFormat, LogLevelNames } from '@node-in-layers/core'
import { DataNamespace } from '@node-in-layers/data'
import * as nilData from '@node-in-layers/data'
import * as myLocalApp from './src/my-local-app/index.js'
import { SystemConfig } from './src/types.js'

export default (): SystemConfig => ({
  systemName: 'my-system-name',
  environment: 'base',
  [CoreNamespace.root]: {
    domains: [nilData, myLocalApp],
    layerOrder: ['services', 'features'],
    logging: {
      logLevel: LogLevelNames.debug,
      logFormat: LogFormat.json,
    },
    modelCruds: true,
    modelFactory: '@node-in-layers/data',
  },
  [DataNamespace.root]: {
    databases: {
      default: {
        datastoreType: 'mysql',
        host: 'localhost',
        port: 3306,
        username: 'app',
        password: 'secret',
      },
    },
  },
})
```

### Multiple Database Support

This package has support for configuring multiple databases through the config file. There must be a "default" database, and any other database can be named and configured. For models to be backed by the correct database, "customModelFactory" must be configured to say which models are going to be backed by the non-default database.

In the following example we configure 3 databases. 1 is the default, the 2nd is a database for "caching" and the 3rd is a database that has "legacy data" in it.

```typescript
import { CoreNamespace, LogFormat, LogLevelNames } from '@node-in-layers/core'
import { DataNamespace } from '@node-in-layers/data'
import * as nilData from '@node-in-layers/data'
import * as myLocalApp from './src/my-local-app/index.js'
import { SystemConfig } from './src/types.js'

export default (): SystemConfig => ({
  systemName: 'my-system-name',
  environment: 'dev',
  [CoreNamespace.root]: {
    domains: [nilData, myLocalApp],
    layerOrder: ['services', 'features'],
    logging: {
      logLevel: LogLevelNames.debug,
      logFormat: LogFormat.json,
    },
    modelCruds: true,
    modelFactory: '@node-in-layers/data',
    customModelFactory: {
      myApp: {
        // Model named "MyModelsPluralName" is backed by the myCacheDb database
        MyModelsPluralName: ['@node-in-layers/data', 'myCacheDb'],
        // Model named "AnotherModels" is backed by the database myLegacyData
        AnotherModels: ['@node-in-layers/data', 'myLegacyData'],
      },
    },
  },
  [DataNamespace.root]: {
    databases: {
      default: {
        datastoreType: 'mysql',
        host: 'localhost',
        port: 3306,
        username: 'app',
        password: 'secret',
      },
      myCacheDb: {
        datastoreType: 'dynamo',
        awsRegion: 'us-east-1',
      },
      myLegacyData: {
        datastoreType: 'sqlite',
        filename: '/data/legacy.sqlite3',
      },
    },
  },
})
```

## How To Use

There are 2 recommended uses of this package.

1. Through the CRUDS interface provided by `@node-in-layers/core`
1. Direct database access

### Cruds Interface

Look at the `@node-in-layers/core` interface for how to access CRUDS model functions.

### Direct Database Access

All of the objects that provide database access to orm portion of `functional-models` is made available in the DatabaseObjects object that comes back from `getDatabases()`. These objects (such as `knexClient`, `opensearchClient`, `mongoClient`, etc) provide the ability to do direct queries on the database using the underlying objects.

### Important SQL Notice

The underlying libraries needed to make sql databases work are not bundled. In order to make one work (say sqlite), you must include it in your individual systems dependencies or devDependencies.

## Configurations

`environment` and `systemName` are taken from the system config and injected by the data services layer. Do not put them on each database entry.

The following contains examples of configurations for each database:

### Dynamo Database

```typescript
{
  datastoreType: 'dynamo',
  awsRegion: string
  httpsAgentConfig?: {
    keepAlive?: boolean
    maxSockets?: number
  }
}
```

### Memory Database

```typescript
{
  datastoreType: 'memory',
}
```

### Mongo Database

```typescript
{
  datastoreType: 'mongo',
  host: string
  port?: number
  username?: string
  password?: string
  connectionString?: string
}
```

### Mysql Database

```typescript
{
  datastoreType: 'mysql',
  host: string
  port?: number
  username?: string
  password?: string
}
```

### Opensearch Database

```typescript
{
  datastoreType: 'opensearch',
  username: string
  password: string
  host: string
}
```

### Postgresql Database

```typescript
{
  datastoreType: 'postgres',
  host: string
  port?: number
  username?: string
  password?: string
}
```

### Sqlite3 Database

```typescript
{
  datastoreType: 'sqlite',
  filename: string
}
```
