"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { initiateCheckout } from "@/lib/payments/paystack"


import { useParams } from "next/navigation"
import { formatCents } from "@/lib/money"
import { ArrowRight } from "lucide-react"

export default function CheckoutPage() {
  const router = useRouter()
  const { slug } = useParams() as { slug: string }
  const [loading, setLoading] = useState(true)
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function start() {
      try {
        const res = await initiateCheckout({ slug })
        // expect { authorization_url } from Paystack init
        // @ts-ignore – the function returns raw response
        setCheckoutUrl(res.authorization_url)
        // redirect immediately
        if (res.authorization_url) {
          window.location.href = res.authorization_url
        }
      } catch (e) {
        console.error(e)
        setError("Failed to start checkout")
      } finally {
        setLoading(false)
      }
    }
    start()
  }, [slug])

  if (loading) return <p>Preparing checkout…</p>
  if (error) return <p className="text-red-600">{error}</p>
  return (
    <div className="max-w-xl mx-auto py-12">
      <h1 className="text-2xl font-bold mb-4">Redirecting to Paystack…</h1>
      {checkoutUrl && (
        <a href={checkoutUrl} className="btn-primary inline-flex items-center">
          Continue to Paystack <ArrowRight className="ml-2" size={16} />
        </a>
      )}
    </div>
  )
}
