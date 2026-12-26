import { useCallback } from 'react'
import { router, useLocalSearchParams } from 'expo-router'
import { snapshot } from '../../src/modules/auth/session'
import { useInventory } from '../../src/modules/inventory/useInventory'
import { Button } from '../../src/modules/inventory/components/StockCards'
import { VendorCard, VendorScreen } from '../../src/modules/vendors/components/VendorViews'
import { canViewVendor, sections, vendorDetails } from '../../src/modules/vendors/services/vendorService'

export default function VendorDetails() {
  const { id } = useLocalSearchParams()
  const state = useInventory(useCallback(signal => vendorDetails(id, signal), [id]))
  return <VendorScreen state={state}>
    {state.data && <>
      <VendorCard vendor={state.data} details />
      {Object.entries(sections).filter(([section]) => canViewVendor(snapshot().session, section))
        .map(([section, title]) => <Button key={section} title={title}
          onPress={() => router.push({ pathname: '/vendors/' + section, params: { id } })} />)}
    </>}
  </VendorScreen>
}
