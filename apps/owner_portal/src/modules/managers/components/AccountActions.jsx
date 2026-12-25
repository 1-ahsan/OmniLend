import { Alert, Pressable, Text } from 'react-native'
import { KeyRound } from 'lucide-react-native'
import { AccountInfo } from './ManagerCard'

export default function AccountActions({ manager, operator, eligible, disabled, onAction, onBegin, onCancel }) {
  const person = operator ?? manager
  const replacement = person.mustChangePassword
  const canReset = operator ? eligible : manager.employment === 'active' && manager.accountStatus === 'active'
  function confirm() {
    if (disabled || (onBegin && !onBegin())) return
    const recipient = operator ? 'operator' : 'manager'
    Alert.alert('Reset password?', person.name + '\n\nThe existing password and all sessions will be invalidated. Share the new temporary password privately. The ' + recipient + ' must replace it at first sign-in.', [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      { text: 'Reset Password', style: 'destructive', onPress: () => onAction('reset-password') },
    ], { cancelable: false })
  }

  return (
    <>
      {operator ? <>
        <Text>Account · {operator.accountStatus ?? (operator.accountStatus === null ? 'No linked account' : 'Unavailable')}</Text>
        <Text>Login eligible · {operator.loginEligible == null ? 'Unavailable' : operator.loginEligible ? 'Yes' : 'No'}</Text>
      </> : <AccountInfo manager={manager} />}
      <Text>Password replacement · {replacement == null ? 'Unavailable' : replacement ? 'Required' : 'Not required'}</Text>
      {canReset ? (
        <Pressable accessibilityRole="button" disabled={disabled} onPress={confirm}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 disabled:opacity-50">
          <KeyRound color="#0f766e" size={18} />
          <Text className="font-semibold text-teal-800">Reset Password</Text>
        </Pressable>
      ) : <Text className="text-slate-600">Reset requires active employment and an active linked account.
        {operator && ' An available branch and active data operator designation are also required.'}</Text>}
    </>
  )
}
