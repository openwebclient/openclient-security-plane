import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLiveAwsDynamoTransport, importValidatedSdkModule } from '../awsSdkRuntimeTransports.ts';

describe('awsSdkRuntimeTransports', () => {
  it('should reject non-object module imports in importValidatedSdkModule', async () => {
    await assert.rejects(() => importValidatedSdkModule('bad-mod', async () => 'nope'), TypeError);
  });

  it('should wire DynamoDB SDK commands and unmarshall pk/sk items cleanly', async () => {
    class MockCmd {
      readonly input: Record<string, unknown>;
      constructor(input: Record<string, unknown> = {}) { this.input = input; }
    }
    class MockDynamoClient {
      async send(cmd: unknown): Promise<Record<string, unknown>> {
        if (!(cmd instanceof MockCmd)) throw new Error('bad cmd');
        if ('KeyConditionExpression' in cmd.input) {
          return { Items: [{ pk: { S: 'LEASE#u1' }, sk: { S: 'SESSION#1' } }] };
        }
        if ('Key' in cmd.input && !('Item' in cmd.input)) {
          return { Item: { pk: { S: 'LEASE#u1' }, sk: { S: 'SESSION#1' } } };
        }
        return {};
      }
    }

    const fakeImporter = async (id: string): Promise<unknown> => {
      if (id === '@aws-sdk/client-dynamodb') {
        return {
          DynamoDBClient: MockDynamoClient,
          GetItemCommand: MockCmd,
          PutItemCommand: MockCmd,
          QueryCommand: MockCmd,
          DeleteItemCommand: MockCmd,
        };
      }
      return {
        marshall: (input: Record<string, unknown>) => input,
        unmarshall: () => ({ pk: 'LEASE#u1', sk: 'SESSION#1' }),
      };
    };

    const transport = await createLiveAwsDynamoTransport('us-east-1', fakeImporter);
    const got = await transport.getItem({ tableName: 't', key: { pk: 'LEASE#u1', sk: 'SESSION#1' } });
    assert.deepEqual(got, { pk: 'LEASE#u1', sk: 'SESSION#1' });

    const queried = await transport.queryByPk({ tableName: 't', pk: 'LEASE#u1', skPrefix: 'SESSION#' });
    assert.equal(queried.length, 1);

    await transport.putItem({ tableName: 't', item: { pk: 'LEASE#u1', sk: 'SESSION#1' } });
    await transport.deleteItem({ tableName: 't', key: { pk: 'LEASE#u1', sk: 'SESSION#1' } });
  });
});
