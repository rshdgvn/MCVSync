<?php

namespace App\Http\Controllers\Staff;

use App\Http\Controllers\Controller;
use App\Http\Resources\ZoneResource;
use App\Models\Client;
use App\Models\Zone;

class ZoneController extends Controller
{
    public function index()
    {
        $this->authorize('viewAny', Client::class);

        return ZoneResource::collection(Zone::query()->orderBy('name')->get());
    }
}
