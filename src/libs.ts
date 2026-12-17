import { ModelType } from 'functional-models'
import kebabCase from 'lodash/kebabCase.js'
import isString from 'lodash/isString.js'

export const getSystemInfrastructureName = ({
  environment,
  systemName,
  component,
}: {
  component?: string
  environment: string
  systemName: string
}) => {
  return component
    ? kebabCase(`${systemName}-${component}-${environment}`)
    : kebabCase(`${systemName}-${environment}`)
}

export const defaultGetTableNameForModel = (
  environment: string,
  systemName: string,
  model: ModelType<any> | string
) => {
  const component = isString(model) ? model : model.getName()
  return getSystemInfrastructureName({ systemName, environment, component })
}

export const getMongoCollectionNameForModel = () => (model: any | string) => {
  if (isString(model)) {
    return kebabCase(model)
  }
  return kebabCase(model.getName())
}
