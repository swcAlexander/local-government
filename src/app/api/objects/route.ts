import Object from "@/libs/models/object";
import connectMongoDB from "@/libs/mongodb";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";

export async function GET() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ data: [], error: "Unauthorized" }, { status: 401 });
    }
    await connectMongoDB();
    const data = await Object.find({ owner: session.user.id }).sort({ createdAt: -1 });
    return NextResponse.json({data}, {status: 201});  
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const data = await req.json();
    await connectMongoDB();
    await Object.create({ ...data, owner: session.user.id });
    return NextResponse.json({message: "Object created!"}, {status: 201});  
}

export async function DELETE(req: any) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const id = req.nextUrl.searchParams.get('id');
    await connectMongoDB();
    await Object.findOneAndDelete({ _id: id, owner: session.user.id });
    return NextResponse.json({message: "Object deleted!"}, {status: 200})
}