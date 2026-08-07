'use client'
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import {
    Form,

} from "@/components/ui/form"

import Image from "next/image";
import Link from "next/link";
import {toast} from "sonner";
import FormField from "@/components/FormField";
import {useRouter} from "next/navigation";
import {signIn, signUp} from "@/lib/action/auth.action";




const authFormSchema = (type: FormType) =>{
    return z.object({
        name: type === 'sign-up' ? z.string().min(3) : z.string().optional(),
        email: z.string().email(),
        password: z.string().min(3),
    })
}

const AuthForm = ({type}:{type:FormType}) => {
    const router = useRouter()

    const formSchema = authFormSchema(type);

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            name: "",
            email: "",
            password: "",
        },
    })

    // 2. Define a submit handler.
    async function onSubmit(values: z.infer<typeof formSchema>) {
        try {
            if ((type === "sign-up")) {
                const {name, email, password} = values;

                const result = await signUp({
                    name:name!,
                    email,
                    password
                })
                if(!result?.success){
                    toast.error(result?.message);
                    return;
                }
                toast.success("Account created successfully.")
               router.push("/sign-in")
            }else {
                const {email, password} = values;

                const result = await signIn({
                    email, password
                })
                if(!result?.success){
                    toast.error(result?.message ?? "Sign in Failed.");
                    return;
                }
                toast.success("Sign in successfully.")
                router.push("/")
                router.refresh()
            }
        } catch (error){

            console.log(error)
            toast.error(`There was an error ${error}`);

        }
    }

    const isSignIn = type === 'sign-in';
    return (
        <div className="card-border w-full max-w-md lg:max-w-[566px]">
            <div className="flex flex-col gap-5 card py-8 px-5 sm:gap-6 sm:py-14 sm:px-10">

                <div className="flex flex-row items-center gap-2 justify-center">
                    <Image src="/logo.svg"
                           alt="logo"
                           height={32}
                           width={38}
                           className="size-8 sm:size-9"
                           priority />
                    <h2 className="text-primary-100">VOCAL HIRE</h2>
                </div>

                <h3 className="text-center sm:text-left">Practice job interview with AI</h3>



            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-5 mt-2 form sm:space-y-6 sm:mt-4">
                    {!isSignIn &&  (
                        <FormField control={form.control}
                                   name="name"
                                   label="Name"
                                   placeholder= "Your name" />
                    )}
                    <FormField control={form.control}
                               name="email"
                               label="Email"
                               placeholder= "Enter your email"
                               type="email"/>
                    <FormField control={form.control}
                               name="password"
                               label="Password"
                               placeholder= "Enter your password"
                               type="password" />

                    <Button className="btn" type="submit">{isSignIn ? 'Sign in ': "Create an Account"}</Button>
                </form>
            </Form>

                <p className='text-center text-sm'>
                    {isSignIn ? "No account yet?" : "Have an account already?"}
                    <Link
                        href={!isSignIn ? "/sign-in" : "/sign-up"}
                        className="font-bold text-primary-200 ml-1 inline-block py-2"
                    >
                        {!isSignIn ? "Sign in" : "Sign up"}
                    </Link>
                </p>
        </div>
        </div>
    )
}
export default AuthForm
