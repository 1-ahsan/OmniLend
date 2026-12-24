import { Text, View } from 'react-native'

export default function TransferHistory({ transfers, designation }) {
  return transfers.map(item => (
    <View key={item.id} className="gap-1 rounded-xl bg-slate-50 p-3">
      <Text className="font-semibold text-slate-900">Transfer · {item.status}</Text>
      <Text>From · {item.source.name}</Text>
      <Text>Destination · {item.destination.name}</Text>
      {designation && item.destinationDesignationId && (
        <Text>Designation · {item.sourceDesignationId && item.sourceDesignationId !== item.destinationDesignationId ?
          designation(item.sourceDesignationId) + ' → ' : ''}{designation(item.destinationDesignationId)}</Text>
      )}
      <Text>Scheduled for · {item.effectiveLabel}</Text>
      <Text>Reason · {item.reason}</Text>
      {item.status === 'pending' && (
        <Text className="text-amber-800">The current branch stays in effect until processing succeeds. Overdue transfers may temporarily block sign-in.</Text>
      )}
      {item.status === 'failed' && <Text className="text-red-700">{item.failure || 'The transfer could not be completed.'} The original assignment was retained.</Text>}
    </View>
  ))
}
